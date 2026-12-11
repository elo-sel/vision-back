import axios from 'axios';
import { AIDetectionResult, AIProvider } from '../types/ai';

/**
 * Adaptador da Fase 2 (docs/ai_model_strategy.md): modelo próprio, treinado
 * com as anomalias que os técnicos forem validando no Diagnóstico Técnico
 * (ex: Vertex AI AutoML Vision Object Detection, treinado com esse dataset).
 *
 * Fica desligado por padrão — `isConfigured()` só retorna true depois que
 * CUSTOM_MODEL_ENDPOINT e CUSTOM_MODEL_API_KEY existirem no `.env`. Até lá,
 * o AIOrchestrator ignora este provedor e o pipeline se comporta
 * exatamente como hoje (só Roboflow). Quando a Fase 2 estiver pronta,
 * basta configurar essas duas variáveis — nenhuma mudança de código é
 * necessária pro ensemble entrar no ar.
 *
 * Contrato esperado do endpoint próprio: recebe a imagem em base64 no body
 * (mesmo formato do Roboflow) e devolve `{ predictions: AIDetectionResult[] }`
 * já no formato normalizado — ou seja, o serviço de serving do modelo
 * próprio deve implementar essa tradução (não o `type` cru do provedor),
 * já que ele é treinado direto na taxonomia interna (Regra 4/8 do AGENTS.md).
 */
export class CustomModelProvider implements AIProvider {
  readonly name = 'custom-model' as const;

  isConfigured(): boolean {
    return !!process.env.CUSTOM_MODEL_ENDPOINT && !!process.env.CUSTOM_MODEL_API_KEY;
  }

  async detect(imageBuffer: Buffer): Promise<AIDetectionResult[]> {
    const endpoint = process.env.CUSTOM_MODEL_ENDPOINT;
    const apiKey = process.env.CUSTOM_MODEL_API_KEY;

    if (!endpoint || !apiKey) {
      throw new Error('CUSTOM_MODEL_ENDPOINT/CUSTOM_MODEL_API_KEY não configurados — modelo próprio (Fase 2) ainda não está pronto.');
    }

    const response = await axios.post<{ predictions: AIDetectionResult[] }>(
      endpoint,
      imageBuffer.toString('base64'),
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Bearer ${apiKey}`,
        },
        maxBodyLength: Infinity,
      }
    );

    return response.data.predictions;
  }
}
