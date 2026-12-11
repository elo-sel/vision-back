import { Request, Response } from 'express';
import { AIService } from '../services/ai-service';

export class AIController {
  private aiService: AIService;

  constructor() {
    this.aiService = new AIService();
  }

  /**
   * Processa o par de imagens (IR + RGB) para detecção de anomalias e persiste os resultados.
   * As anomalias são criadas como subcoleção da inspeção.
   * Rota: POST /api/ai/invoke/:inspectionId
   */
  async invoke(req: Request, res: Response) {
    try {
      const { inspectionId } = req.params as Record<string, string>;
      const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
      const irFile = files?.irImage?.[0];
      const rgbFile = files?.rgbImage?.[0];

      if (!inspectionId) {
        return res.status(400).json({ error: 'O ID da inspeção é obrigatório.' });
      }

      if (!irFile) {
        return res.status(400).json({ error: 'A imagem termográfica (IR) é obrigatória.' });
      }

      if (!rgbFile) {
        return res.status(400).json({ error: 'A imagem visual (RGB) é obrigatória (Regra 6 — armazenada mesmo não sendo mais exibida na tela de análise).' });
      }

      // Executa o pipeline de IA (análise roda sobre o canal térmico)
      const results = await this.aiService.analyzeImage(inspectionId, irFile.buffer, rgbFile.buffer);

      return res.status(200).json({
        message: 'Análise concluída com sucesso.',
        count: results.length,
        anomalies: results
      });
    } catch (error: any) {
      if (error.message === 'Inspeção não encontrada') {
        return res.status(404).json({ error: error.message });
      }
      console.error('❌ Erro no AIController:', error);
      return res.status(500).json({
        error: 'Falha ao processar imagem.',
        details: error.message
      });
    }
  }
}
