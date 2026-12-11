import { getProjectRepository } from '../repositories';
import { Anomaly } from '../models/anomaly';
import { Project } from '../models/project';
import { ProjectService } from './project-service';
import { AnomalyService } from './anomaly-service';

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
  private projectService = new ProjectService();
  private anomalyService = new AnomalyService();

  /**
   * Marca o relatório do projeto como gerado/salvo (Painel de Relatórios —
   * "Confirmar e Gerar PDF"). Conclui "Elaboração do Relatório" e já marca
   * "Entrega Final" (etapa 8, última do lifecycle), pois o relatório
   * disponível É o critério de entrega (Regra do lifecycle operacional).
   */
  async markReportGenerated(projectId: string): Promise<Project> {
    const project = await this.projectService.advanceStepIfBelow(projectId, 8);
    if (!project) {
      throw new Error('Projeto não encontrado');
    }
    return project;
  }

  /**
   * Consolda todos os dados necessários para a renderização de um relatório no Front-end.
   * @param projectId ID do projeto.
   * @returns Pacote de dados estruturado e filtrado.
   */
  async getReportPackage(projectId: string): Promise<ReportPackage> {
    const projectRepo = getProjectRepository();

    // 1. Buscar Projeto
    const project = await projectRepo.findById(projectId);
    if (!project) {
      throw new Error('Projeto não encontrado');
    }

    // 2. Buscar Anomalias vinculadas ao projeto (subcoleções de suas inspeções)
    const projectAnomalies = await this.anomalyService.listByProject(projectId);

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
