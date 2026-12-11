import { Request, Response } from 'express';
import { ReportDataService } from '../services/report-data-service';

export class ReportController {
  private reportService: ReportDataService;

  constructor() {
    this.reportService = new ReportDataService();
  }

  async getReportPackage(req: Request, res: Response) {
    const { id } = req.params as Record<string, string>;

    try {
      const data = await this.reportService.getReportPackage(id);
      return res.status(200).json(data);
    } catch (error: any) {
      console.error(`❌ Erro ao gerar pacote de relatório para o projeto ${id}:`, error);
      if (error.message === 'Projeto não encontrado') {
        return res.status(404).json({ error: error.message });
      }
      return res.status(500).json({ error: 'Erro interno ao processar dados do relatório' });
    }
  }

  /**
   * Marca o relatório do projeto como gerado/salvo, avançando o lifecycle
   * até "Entrega Final".
   * Rota: POST /api/projects/:id/report-generated
   */
  async markGenerated(req: Request, res: Response) {
    const { id } = req.params as Record<string, string>;

    try {
      const project = await this.reportService.markReportGenerated(id);
      return res.status(200).json(project);
    } catch (error: any) {
      if (error.message === 'Projeto não encontrado') {
        return res.status(404).json({ error: error.message });
      }
      console.error(`❌ Erro ao marcar relatório como gerado para o projeto ${id}:`, error);
      return res.status(500).json({ error: 'Erro interno ao marcar relatório como gerado' });
    }
  }
}
