import axios from 'axios';
import { AIDetectionResult, AIProvider } from '../types/ai';

interface RoboflowPrediction {
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
  class: string;
}

interface RoboflowResponse {
  predictions: RoboflowPrediction[];
  image: { width: number; height: number };
}

export interface ClassMapping {
  keyword: string;
  type: string;
  // ΔT "proxy" usado apenas quando o provedor não devolve temperatura real (Fase 0).
  // Mantém a mesma escala de determineSeverity() (utils/severity.ts) para as duas fases.
  proxyDeltaT: number;
}

export interface RoboflowModelConfig {
  datasetLabel: string;
  endpoint: string;
  classMapping: ClassMapping[];
}

export type RoboflowModelKey = 'thermal-anomalies' | 'solar-combined' | 'solar-panel';

/**
 * Modelos Roboflow avaliados e aprovados (docs/ai_model_strategy.md, seção 3).
 * Só UM fica ativo por vez (env var ROBOFLOW_MODEL) — rodar vários em
 * paralelo multiplicaria custo/latência por chamada de IA sem ganho
 * comprovado ainda; a troca é só configuração, sem deploy de código novo.
 *
 * O dataset "solar cell defect detection" (Nivin, universe.roboflow.com/
 * nivin-heij3/solar-cell-defect-detection-wpmm9) foi avaliado e DESCARTADO:
 * os nomes de classe do export estão corrompidos — "solar - v2 2022-02-03
 * 3:21pm" e "==============================" — sem correspondência possível
 * com a taxonomia interna (Regra 4/8 do AGENTS.md). Reavaliar só se uma
 * versão com anotação corrigida for publicada.
 */
const MODEL_REGISTRY: Record<RoboflowModelKey, RoboflowModelConfig> = {
  'thermal-anomalies': {
    datasetLabel: 'Thermal Anomalies (Solar Panel Data Set) v2 — solar-panel-data-set/thermal-anomalies-jev7w',
    endpoint: 'https://detect.roboflow.com/thermal-anomalies-jev7w/2',
    // ⚠️ Nomes exatos de classe a confirmar contra a resposta real da API —
    // correspondência por palavra-chave (case-insensitive) tolera pequenas
    // variações de nomenclatura entre versões do dataset.
    classMapping: [
      { keyword: 'diode', type: 'Diodo Bypass Aberto', proxyDeltaT: 45 },
      { keyword: 'reverse polarity', type: 'Polaridade Invertida', proxyDeltaT: 45 },
      { keyword: 'string outage', type: 'String Inativa', proxyDeltaT: 45 },
      { keyword: 'multiple', type: 'Múltiplos Pontos Quentes', proxyDeltaT: 25 },
      { keyword: 'high', type: 'Ponto Quente', proxyDeltaT: 25 },
      { keyword: 'medium', type: 'Ponto Quente', proxyDeltaT: 20 },
      { keyword: 'low', type: 'Ponto Quente Leve', proxyDeltaT: 5 },
    ],
  },
  'solar-combined': {
    datasetLabel: 'solar combined (Aidan Macdougall) v1 — aidan-macdougall/solar-combined',
    endpoint: 'https://detect.roboflow.com/solar-combined/1',
    // Classe única confirmada via API do Roboflow (project.classes): "Hotspot".
    classMapping: [
      { keyword: 'hotspot', type: 'Ponto Quente', proxyDeltaT: 25 },
    ],
  },
  'solar-panel': {
    datasetLabel: 'Solar Panel (Marius Lee) v1 — marius-lee/solar-panel-xynk8',
    endpoint: 'https://detect.roboflow.com/solar-panel-xynk8/1',
    // Classes confirmadas via API do Roboflow: "Defect" (3618 anotações),
    // "Defects" (365) e "birdpoop". "birdpoop" mapeia direto para Sujeira
    // (Regra 8). "Defects" (plural, ~10x menos frequente) é tratada como
    // região com múltiplos defeitos agrupados; "Defect" (singular, caso
    // comum) como ponto único — heurística baseada na proporção das
    // contagens, sem descrição oficial do dataset; reavaliar com inferência
    // real assim que o modelo estiver em uso.
    classMapping: [
      { keyword: 'birdpoop', type: 'Sujeira', proxyDeltaT: 5 },
      { keyword: 'defects', type: 'Múltiplos Pontos Quentes', proxyDeltaT: 25 },
      { keyword: 'defect', type: 'Ponto Quente', proxyDeltaT: 20 },
    ],
  },
};

const DEFAULT_MODEL_KEY: RoboflowModelKey = 'thermal-anomalies';

const resolveModelKey = (): RoboflowModelKey => {
  const configured = process.env.ROBOFLOW_MODEL as RoboflowModelKey | undefined;
  return configured && configured in MODEL_REGISTRY ? configured : DEFAULT_MODEL_KEY;
};

/** Config do modelo Roboflow atualmente selecionado (env var ROBOFLOW_MODEL). */
export const getActiveModelConfig = (): RoboflowModelConfig => MODEL_REGISTRY[resolveModelKey()];

const ROBOFLOW_CONFIDENCE_THRESHOLD = Number(process.env.ROBOFLOW_CONFIDENCE_THRESHOLD) || 5;

export const translateClass = (
  rawClass: string,
  classMapping: ClassMapping[] = getActiveModelConfig().classMapping
): { type: string; proxyDeltaT: number } => {
  const normalized = rawClass.toLowerCase();
  const match = classMapping.find(entry => normalized.includes(entry.keyword));
  // Classe desconhecida: tratada como Médio (força revisão do técnico, nunca some da fila de validação)
  return match ?? { type: rawClass, proxyDeltaT: 20 };
};

/**
 * Adaptador da Fase 0 (docs/ai_model_strategy.md): consome o modelo
 * pré-treinado hospedado no Roboflow via API e normaliza a resposta para
 * o contrato AIDetectionResult, único formato que o ai-service.ts conhece.
 * Roda SEMPRE, mesmo depois que a Fase 2 (modelo próprio) entrar no ar —
 * ver ai-orchestrator.ts. Qual modelo Roboflow específico roda é definido
 * em runtime por ROBOFLOW_MODEL (ver MODEL_REGISTRY acima).
 */
export class RoboflowProvider implements AIProvider {
  readonly name = 'roboflow' as const;

  isConfigured(): boolean {
    return !!process.env.ROBOFLOW_API_KEY;
  }

  async detect(imageBuffer: Buffer): Promise<AIDetectionResult[]> {
    const apiKey = process.env.ROBOFLOW_API_KEY;
    if (!apiKey) {
      throw new Error('ROBOFLOW_API_KEY não configurada. Defina-a no .env antes de acionar o pipeline de IA.');
    }

    const modelConfig = getActiveModelConfig();
    // Escape-hatch para testes/ambientes que precisem de um endpoint fora do registro,
    // mas mantém o class mapping do modelo selecionado (endpoint e mapeamento
    // normalmente andam juntos — trocar só o endpoint é responsabilidade de quem configura).
    const endpoint = process.env.ROBOFLOW_MODEL_ENDPOINT || modelConfig.endpoint;

    const response = await axios.post<RoboflowResponse>(
      endpoint,
      imageBuffer.toString('base64'),
      {
        params: { api_key: apiKey, confidence: ROBOFLOW_CONFIDENCE_THRESHOLD, overlap: 30 },
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      }
    );

    const { predictions, image } = response.data;

    return predictions.map((prediction): AIDetectionResult => {
      const { type, proxyDeltaT } = translateClass(prediction.class, modelConfig.classMapping);
      const halfWidth = prediction.width / 2;
      const halfHeight = prediction.height / 2;

      return {
        type,
        confidence: prediction.confidence,
        boundingBox: {
          xMin: (prediction.x - halfWidth) / image.width,
          yMin: (prediction.y - halfHeight) / image.height,
          xMax: (prediction.x + halfWidth) / image.width,
          yMax: (prediction.y + halfHeight) / image.height,
        },
        deltaT: proxyDeltaT,
      };
    });
  }
}
