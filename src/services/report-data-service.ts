import { getProjectRepository, getAnomalyRepository } from '../repositories';
import { Anomaly } from '../models/anomaly';

export interface ReportPackage {
  project: any;
  anomalies: Anomaly[];
  summary: {
    counts: {
      critical: number;
      medium: number;
      low: number;
    };
    totalAnomalies: number;
  };
}

export class ReportDataService {
  /**
   * Consolda todos os dados necessários para a renderização de um relatório no Front-end.
   * @param projectId ID do projeto.
   * @returns Pacote de dados estruturado e filtrado.
   */
  async getReportPackage(projectId: string): Promise<ReportPackage> {
    const projectRepo = getProjectRepository();
    const anomalyRepo = getAnomalyRepository();

    // 1. Buscar Projeto
    const project = await projectRepo.findById(projectId);
    if (!project) {
      throw new Error('Projeto não encontrado');
    }

    // 2. Buscar Anomalias vinculadas ao projeto
    const allAnomalies = await anomalyRepo.find();
    const projectAnomalies = allAnomalies.filter(a => a.projectId === projectId);

    // 3. Aplicar Filtro Normativo (Regra 10)
    // Ocultar 'Pendente' e 'Falso Positivo'
    const filteredAnomalies = projectAnomalies.filter(a => 
      a.status !== 'Pendente' && a.status !== 'Falso Positivo'
    );

    // 4. Calcular Estatísticas
    const counts = {
      critical: filteredAnomalies.filter(a => a.severity === 'Crítico').length,
      medium: filteredAnomalies.filter(a => a.severity === 'Médio').length,
      low: filteredAnomalies.filter(a => a.severity === 'Baixo').length,
    };

    return {
      project,
      anomalies: filteredAnomalies,
      summary: {
        counts,
        totalAnomalies: filteredAnomalies.length
      }
    };
  }
}
