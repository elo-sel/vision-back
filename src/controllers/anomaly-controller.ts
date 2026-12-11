import { Request, Response } from 'express';
import { AnomalyService, AnomalyAccessUser } from '../services/anomaly-service';

export class AnomalyController {
  private anomalyService: AnomalyService;

  constructor() {
    this.anomalyService = new AnomalyService();
  }

  /**
   * Lista todas as anomalias de um projeto específico (agregando as
   * subcoleções de anomalias de todas as suas inspeções).
   * Rota: GET /api/projects/:id/anomalies
   */
  async listByProject(req: Request, res: Response) {
    try {
      const { id: projectId } = req.params as Record<string, string>;

      if (!projectId) {
        return res.status(400).json({ error: 'O ID do projeto é obrigatório.' });
      }

      const anomalies = await this.anomalyService.listByProject(projectId);
      return res.status(200).json(anomalies);
    } catch (error: any) {
      console.error('❌ Erro no AnomalyController:', error);
      return res.status(500).json({
        error: 'Falha ao buscar anomalias.',
        details: error.message
      });
    }
  }

  /**
   * Busca o detalhe de uma anomalia específica (tela de detalhe do Diagnóstico Técnico).
   * Rota: GET /api/inspections/:inspectionId/anomalies/:anomalyId
   */
  async getById(req: Request, res: Response) {
    try {
      const { inspectionId, anomalyId } = req.params as Record<string, string>;
      const user = (req as Request & { user?: AnomalyAccessUser }).user;
      const anomaly = await this.anomalyService.getById(inspectionId, anomalyId, user);
      return res.status(200).json(anomaly);
    } catch (error: any) {
      if (error.message === 'Inspeção não encontrada' || error.message === 'Anomalia não encontrada') {
        return res.status(404).json({ error: error.message });
      }
      if (error.message.includes('permissão')) {
        return res.status(403).json({ error: error.message });
      }
      console.error('❌ Erro ao buscar anomalia:', error);
      return res.status(500).json({ error: 'Falha ao buscar anomalia.' });
    }
  }

  /**
   * Atualiza o status de validação de uma anomalia (técnico revisando o
   * diagnóstico da IA no Diagnóstico Técnico).
   * Rota: PATCH /api/inspections/:inspectionId/anomalies/:anomalyId/status
   */
  async updateStatus(req: Request, res: Response) {
    try {
      const { inspectionId, anomalyId } = req.params as Record<string, string>;
      const { status } = req.body;

      if (!status) {
        return res.status(400).json({ error: 'O campo "status" é obrigatório.' });
      }

      const anomaly = await this.anomalyService.updateStatus(inspectionId, anomalyId, status);
      return res.status(200).json(anomaly);
    } catch (error: any) {
      if (error.message === 'Inspeção não encontrada' || error.message === 'Anomalia não encontrada') {
        return res.status(404).json({ error: error.message });
      }
      if (error.message.startsWith('Status inválido')) {
        return res.status(400).json({ error: error.message });
      }
      console.error('❌ Erro ao atualizar status da anomalia:', error);
      return res.status(500).json({ error: 'Falha ao atualizar status da anomalia.' });
    }
  }
}
