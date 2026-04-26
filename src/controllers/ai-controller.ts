import { Request, Response } from 'express';
import { AIService } from '../services/ai-service';

const aiService = new AIService();

export class AIController {
  /**
   * Dispara a inferência de IA para uma imagem enviada
   */
  async invoke(req: Request, res: Response) {
    try {
      const { projectId } = req.params;
      const { unitId } = req.body;
      const file = req.file;

      if (!file) {
        return res.status(400).json({ error: 'Nenhuma imagem enviada' });
      }

      if (!unitId) {
        return res.status(400).json({ error: 'O ID da sub-usina (unitId) é obrigatório' });
      }

      const anomalies = await aiService.invokeInference(projectId, unitId, file.buffer);
      
      res.status(200).json({
        message: 'Inferência concluída com sucesso',
        anomaliesCount: anomalies.length,
        anomalies
      });
    } catch (error: any) {
      console.error('❌ Erro no AIController:', error);
      res.status(500).json({ error: error.message });
    }
  }
}
