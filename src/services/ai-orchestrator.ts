import { AIDetectionResult, AIProvider } from '../types/ai';
import { RoboflowProvider } from './roboflow-provider';
import { CustomModelProvider } from './custom-model-provider';

// Duas bounding boxes acima desse IoU (Intersection over Union) são
// consideradas "a mesma anomalia" pelos dois provedores.
const IOU_AGREEMENT_THRESHOLD = 0.3;

function intersectionOverUnion(a: AIDetectionResult['boundingBox'], b: AIDetectionResult['boundingBox']): number {
  const xMin = Math.max(a.xMin, b.xMin);
  const yMin = Math.max(a.yMin, b.yMin);
  const xMax = Math.min(a.xMax, b.xMax);
  const yMax = Math.min(a.yMax, b.yMax);

  const intersection = Math.max(0, xMax - xMin) * Math.max(0, yMax - yMin);
  if (intersection === 0) return 0;

  const areaA = (a.xMax - a.xMin) * (a.yMax - a.yMin);
  const areaB = (b.xMax - b.xMin) * (b.yMax - b.yMin);
  const union = areaA + areaB - intersection;

  return union > 0 ? intersection / union : 0;
}

/**
 * Roda o(s) provedor(es) de IA configurados e reconcilia os resultados.
 *
 * Regra de negócio (definida com o usuário): o Roboflow (Fase 0) SEMPRE
 * roda, mesmo depois que o modelo próprio (Fase 2) entrar em produção —
 * ele nunca é descartado. Se o modelo próprio também estiver configurado,
 * roda em paralelo e as detecções são reconciliadas por sobreposição
 * espacial (IoU) das bounding boxes:
 *   - Os dois concordam na mesma região → usa a classificação do modelo
 *     próprio (é o que aprende com a validação técnica) e marca
 *     `source: 'ambos'` — sinal de alta confiança pro técnico.
 *   - Só um dos dois detectou → mantém, marcado com a origem única. Ainda
 *     assim vai pra fila de validação (nenhuma detecção é descartada
 *     automaticamente; quem decide é sempre o técnico).
 *
 * Enquanto CUSTOM_MODEL_ENDPOINT/CUSTOM_MODEL_API_KEY não existirem, o
 * comportamento é idêntico ao pipeline atual (só Roboflow) — a ativação da
 * Fase 2 é automática assim que essas variáveis forem configuradas, sem
 * precisar mexer em código.
 */
export class AIOrchestrator {
  constructor(
    private roboflow: AIProvider = new RoboflowProvider(),
    private customModel: AIProvider = new CustomModelProvider(),
  ) {}

  async detect(imageBuffer: Buffer): Promise<AIDetectionResult[]> {
    const roboflowResults = (await this.roboflow.detect(imageBuffer))
      .map(result => ({ ...result, source: 'roboflow' as const }));

    if (!this.customModel.isConfigured()) {
      return roboflowResults;
    }

    let customResults: AIDetectionResult[];
    try {
      customResults = (await this.customModel.detect(imageBuffer))
        .map(result => ({ ...result, source: 'custom-model' as const }));
    } catch (error) {
      // O modelo próprio é complementar — se ele cair, o Roboflow sozinho
      // ainda garante a triagem (nunca é descartado).
      console.error('⚠️ Modelo próprio (Fase 2) falhou — seguindo só com o Roboflow:', error);
      return roboflowResults;
    }

    return this.reconcile(roboflowResults, customResults);
  }

  private reconcile(roboflowResults: AIDetectionResult[], customResults: AIDetectionResult[]): AIDetectionResult[] {
    const merged: AIDetectionResult[] = [];
    const matchedCustomIndexes = new Set<number>();

    for (const rf of roboflowResults) {
      const matchIndex = customResults.findIndex((cm, idx) =>
        !matchedCustomIndexes.has(idx)
        && intersectionOverUnion(rf.boundingBox, cm.boundingBox) >= IOU_AGREEMENT_THRESHOLD
      );

      if (matchIndex >= 0) {
        matchedCustomIndexes.add(matchIndex);
        merged.push({ ...customResults[matchIndex], source: 'ambos' });
      } else {
        merged.push(rf);
      }
    }

    customResults.forEach((cm, idx) => {
      if (!matchedCustomIndexes.has(idx)) merged.push(cm);
    });

    return merged;
  }
}
