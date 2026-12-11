import { Anomaly } from '../models/anomaly';
import { getInspectionRepository } from '../repositories';
import { determineSeverity } from '../utils/severity';
import { extractGpsCoordinates } from '../utils/exif';
import { StorageService } from './storage-service';
import { AIOrchestrator } from './ai-orchestrator';
import { ProjectService } from './project-service';
import { AnomalyService } from './anomaly-service';

export class AIService {
  private storageService: StorageService;
  private aiOrchestrator: AIOrchestrator;
  private projectService: ProjectService;
  private anomalyService: AnomalyService;

  constructor() {
    this.storageService = new StorageService();
    this.aiOrchestrator = new AIOrchestrator();
    this.projectService = new ProjectService();
    this.anomalyService = new AnomalyService();
  }

  /**
   * Executa o pipeline completo: Upload (IR + RGB) -> Análise -> Persistência.
   *
   * As imagens são salvas no Storage ANTES de acionar a IA: se o provedor
   * de IA falhar (rede, rate limit, modelo indisponível), as imagens não se
   * perdem — ficam disponíveis para uma nova tentativa de análise depois.
   *
   * A análise em si roda pelo AIOrchestrator (ver ai-orchestrator.ts): o
   * Roboflow (Fase 0) sempre roda; se o modelo próprio (Fase 2) estiver
   * configurado, roda também e os resultados são reconciliados.
   *
   * Regra 5 (AGENTS.md): a marcação da bounding box NÃO é desenhada aqui —
   * as coordenadas ficam normalizadas (0 a 1) e o front-end (AnomalyVisualizer)
   * desenha a mesma marcação sobre as duas imagens dinamicamente via CSS,
   * já que IR e RGB são capturadas com o mesmo enquadramento.
   *
   * @param inspectionId ID da inspeção vinculada — as anomalias são criadas
   *   como subcoleção dela (`inspections/{inspectionId}/anomalies`)
   * @param irBuffer Buffer da imagem termográfica (canal usado pela IA)
   * @param rgbBuffer Buffer da imagem visual sincronizada
   */
  async analyzeImage(inspectionId: string, irBuffer: Buffer, rgbBuffer: Buffer): Promise<Anomaly[]> {
    const inspectionRepo = getInspectionRepository();
    const inspection = await inspectionRepo.findById(inspectionId);
    if (!inspection) {
      throw new Error('Inspeção não encontrada');
    }

    const projectId = inspection.projectId || inspection.unitId;

    // 1. Upload das duas imagens originais (sem marcação) para o Cloudinary — feito
    // antes de acionar a IA, para não perder as imagens se a análise falhar.
    const [irUpload, rgbUpload] = await Promise.all([
      this.storageService.uploadImage(irBuffer, `inspections/${inspectionId}/ir_${Date.now()}.jpg`),
      this.storageService.uploadImage(rgbBuffer, `inspections/${inspectionId}/rgb_${Date.now()}.jpg`),
    ]);

    // 2. Chamada ao(s) provedor(es) de IA (docs/ai_model_strategy.md) e extração
    // de GPS do EXIF da imagem IR (utils/exif.ts) — em paralelo, independentes.
    // Nenhum fallback silencioso na IA: se o provedor falhar, o erro sobe para
    // o controller (o técnico não pode validar uma anomalia que a IA nunca
    // analisou de verdade). O GPS, ao contrário, é best-effort: nem toda
    // captura tem esse dado, e a ausência dele não pode derrubar a análise —
    // ver "Visão Geral da Usina" (mosaico) no front, que já lida com isso.
    const [detections, gpsCoordinates] = await Promise.all([
      this.aiOrchestrator.detect(irBuffer),
      extractGpsCoordinates(irBuffer),
    ]);

    // 3. Código sequencial curto (ex: PT-01) por projeto — só para exibição.
    // Continua a contagem a partir das anomalias já existentes no projeto.
    const existingCount = projectId ? (await this.anomalyService.listByProject(projectId)).length : 0;

    const results: Anomaly[] = [];

    for (const [index, detection] of detections.entries()) {
      const { type, boundingBox, deltaT, affectedArea, source, confidence } = detection;

      // Regra 4 (ΔT/estrutural) + Regra 8 (Sombreamento por área) — utils/severity.ts
      const severity = determineSeverity({ type, deltaT, affectedArea });

      // 4. Persistência no Firestore, como subcoleção da inspeção
      const anomaly = new Anomaly();
      anomaly.code = `PT-${String(existingCount + index + 1).padStart(2, '0')}`;
      anomaly.projectId = projectId;
      anomaly.inspectionId = inspectionId;
      anomaly.type = type;
      anomaly.confidence = confidence;
      anomaly.severity = severity;
      anomaly.deltaT = deltaT ?? 0;
      anomaly.affectedArea = affectedArea;
      anomaly.status = 'Pendente';
      anomaly.detectionSource = source;
      if (gpsCoordinates) {
        anomaly.coordinates = gpsCoordinates;
      }

      // Já normalizado pelo provedor (Regra 6) — reaproveitado como está para as duas imagens
      anomaly.boundingBox = {
        x: boundingBox.xMin,
        y: boundingBox.yMin,
        width: boundingBox.xMax - boundingBox.xMin,
        height: boundingBox.yMax - boundingBox.yMin,
      };

      anomaly.irUrl = irUpload.cloudinaryUrl;
      anomaly.rgbUrl = rgbUpload.cloudinaryUrl;

      const savedAnomaly = await inspection.anomalies.create(anomaly);
      results.push(savedAnomaly);
    }

    // 5. Próximo passo: a análise concluída inicia "Análise das Imagens" (etapa 6)
    // no lifecycle do projeto. Falha aqui não deve derrubar a análise já concluída.
    if (projectId) {
      try {
        await this.projectService.advanceStepIfBelow(projectId, 6);
      } catch (error) {
        console.error('⚠️ Falha ao avançar o lifecycle do projeto após análise de IA:', error);
      }
    }

    return results;
  }
}
