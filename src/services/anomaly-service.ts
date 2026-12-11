import { Anomaly } from '../models/anomaly';
import { getInspectionRepository } from '../repositories';
import { ProjectService } from './project-service';

const VALID_STATUSES: Anomaly['status'][] = ['Pendente', 'Em Análise', 'Falso Positivo', 'Resolvido'];

export class AnomalyService {
  private projectService: ProjectService;

  constructor() {
    this.projectService = new ProjectService();
  }

  /**
   * Lista todas as anomalias de um projeto, agregando as subcoleções
   * (`inspections/{id}/anomalies`) de todas as inspeções vinculadas a ele.
   */
  async listByProject(projectId: string): Promise<Anomaly[]> {
    const inspectionRepo = getInspectionRepository();

    // Inspeções podem referenciar o projeto por `projectId` (campo correto)
    // ou por `unitId` (convenção legada usada em fluxos antigos — ver AGENTS.md)
    const [byProjectId, byUnitId] = await Promise.all([
      inspectionRepo.whereEqualTo('projectId', projectId).find(),
      inspectionRepo.whereEqualTo('unitId', projectId).find(),
    ]);

    const inspectionsById = new Map(
      [...byProjectId, ...byUnitId].map(inspection => [inspection.id, inspection])
    );

    const anomaliesByInspection = await Promise.all(
      Array.from(inspectionsById.values()).map(inspection => inspection.anomalies.find())
    );

    return anomaliesByInspection.flat();
  }

  /**
   * Busca uma anomalia específica (Diagnóstico Técnico > detalhe da anomalia).
   */
  async getById(inspectionId: string, anomalyId: string): Promise<Anomaly> {
    const inspection = await getInspectionRepository().findById(inspectionId);
    if (!inspection) {
      throw new Error('Inspeção não encontrada');
    }

    const anomaly = await inspection.anomalies.findById(anomalyId);
    if (!anomaly) {
      throw new Error('Anomalia não encontrada');
    }

    return anomaly;
  }

  /**
   * Atualiza o status de validação de uma anomalia (fluxo do técnico no
   * Diagnóstico Técnico). A primeira validação (status saindo de 'Pendente')
   * conclui "Análise das Imagens" e inicia "Elaboração do Relatório" (etapa 7)
   * no lifecycle do projeto.
   */
  async updateStatus(inspectionId: string, anomalyId: string, status: Anomaly['status']): Promise<Anomaly> {
    if (!VALID_STATUSES.includes(status)) {
      throw new Error(`Status inválido. Use um de: ${VALID_STATUSES.join(', ')}`);
    }

    const inspection = await getInspectionRepository().findById(inspectionId);
    if (!inspection) {
      throw new Error('Inspeção não encontrada');
    }

    const anomaly = await inspection.anomalies.findById(anomalyId);
    if (!anomaly) {
      throw new Error('Anomalia não encontrada');
    }

    anomaly.status = status;
    await inspection.anomalies.update(anomaly);

    if (status !== 'Pendente' && anomaly.projectId) {
      try {
        await this.projectService.advanceStepIfBelow(anomaly.projectId, 7);
      } catch (error) {
        console.error('⚠️ Falha ao avançar o lifecycle do projeto após validar anomalia:', error);
      }
    }

    return anomaly;
  }
}
