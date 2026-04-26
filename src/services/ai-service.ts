import axios from 'axios';
import { createCanvas, loadImage } from 'canvas';
import { Anomaly } from '../models/anomaly';
import { getAnomalyRepository } from '../repositories';
import { StorageService } from './storage-service';

const storageService = new StorageService();

export class AIService {
  private HF_API_URL = 'https://api-inference.huggingface.co/models/facebook/detr-resnet-50'; // Exemplo de modelo gratuito
  private HF_TOKEN = process.env.HUGGINGFACE_TOKEN;

  /**
   * Orquestra a detecção de anomalias
   */
  async invokeInference(projectId: string, unitId: string, imageBuffer: Buffer): Promise<Anomaly[]> {
    console.log(`🤖 Iniciando inferência para o projeto: ${projectId}`);

    // 1. Chamar API de Visão Computacional (Hugging Face)
    const detections = await this.callAIModel(imageBuffer);

    // 2. Processar Imagem com Canvas (Desenhar Bounding Boxes)
    const processedImageBuffer = await this.drawBoundingBoxes(imageBuffer, detections);

    // 3. Salvar Imagens (Fallback)
    const storagePaths = {
      original: `projects/${projectId}/units/${unitId}/original_${Date.now()}.jpg`,
      processed: `projects/${projectId}/units/${unitId}/detected_${Date.now()}.jpg`
    };

    const originalUrls = await storageService.uploadImage(imageBuffer, storagePaths.original);
    const processedUrls = await storageService.uploadImage(processedImageBuffer, storagePaths.processed);

    // 4. Persistir Anomalias no Firestore
    const imageMeta = await loadImage(imageBuffer);
    const { width: imgW, height: imgH } = imageMeta;

    const anomalies: Anomaly[] = [];
    for (const det of detections) {
      const anomaly = new Anomaly();
      anomaly.projectId = projectId;
      anomaly.unitId = unitId;
      anomaly.type = det.label;
      anomaly.severity = 'Médio'; 
      anomaly.status = 'Pendente';
      anomaly.irUrl = originalUrls.firebaseUrl;
      anomaly.irCloudinaryUrl = originalUrls.cloudinaryUrl;
      anomaly.rgbUrl = processedUrls.firebaseUrl;
      anomaly.rgbCloudinaryUrl = processedUrls.cloudinaryUrl;
      
      // Normalização (0 a 1) para o Digital Twin
      anomaly.boundingBox = {
        x: det.box.xmin / imgW,
        y: det.box.ymin / imgH,
        width: (det.box.xmax - det.box.xmin) / imgW,
        height: (det.box.ymax - det.box.ymin) / imgH
      };

      anomaly.timestamps = { createdAt: new Date(), updatedAt: new Date() };
      
      const saved = await getAnomalyRepository().create(anomaly);
      anomalies.push(saved);
    }

    return anomalies;
  }

  private async callAIModel(imageBuffer: Buffer) {
    if (!this.HF_TOKEN) throw new Error('HUGGINGFACE_TOKEN não configurado');

    const response = await axios.post(this.HF_API_URL, imageBuffer, {
      headers: { Authorization: `Bearer ${this.HF_TOKEN}` }
    });

    return response.data; // Formato padrão: [{ label, score, box: { xmin, ymin, xmax, ymax } }]
  }

  private async drawBoundingBoxes(buffer: Buffer, detections: any[]): Promise<Buffer> {
    const image = await loadImage(buffer);
    const canvas = createCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d');

    ctx.drawImage(image, 0, 0);
    ctx.strokeStyle = '#FF0000';
    ctx.lineWidth = 5;
    ctx.font = '20px Arial';
    ctx.fillStyle = '#FF0000';

    for (const det of detections) {
      const { xmin, ymin, xmax, ymax } = det.box;
      // Desenhar Retângulo
      ctx.strokeRect(xmin, ymin, xmax - xmin, ymax - ymin);
      // Desenhar Label
      ctx.fillText(`${det.label} (${(det.score * 100).toFixed(1)}%)`, xmin, ymin > 20 ? ymin - 10 : ymin + 20);
    }

    return canvas.toBuffer('image/jpeg');
  }
}
