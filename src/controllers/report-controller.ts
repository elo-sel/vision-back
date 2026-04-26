import { Request, Response } from 'express';
import { ReportDataService } from '../services/report-data-service';

export class ReportController {
  private reportService: ReportDataService;

  constructor() {
    this.reportService = new ReportDataService();
  }

  async getReportPackage(req: Request, res: Response) {
    const { id } = req.params;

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
}
