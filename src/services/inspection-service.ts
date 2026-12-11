import { Inspection } from '../models/inspection';
import { getInspectionRepository } from '../repositories';
import { ProjectService } from './project-service';

const VALID_INSPECTION_STATUSES: Inspection['status'][] = ['Aguardando Upload', 'Em Processamento', 'Concluída'];

export class InspectionService {
  private projectService: ProjectService;

  constructor() {
    this.projectService = new ProjectService();
  }

  async listInspections(user: any): Promise<Inspection[]> {
    const repo = getInspectionRepository();
    // Simplified RBAC for now: admins see all, clients would need filter
    if (user.role === 'ADMIN' || user.role === 'OPERATOR') {
      return repo.find();
    }
    // Future: filter by project access
    return [];
  }

  async getById(id: string, user: any): Promise<Inspection> {
    const repo = getInspectionRepository();
    const inspection = await repo.findById(id);

    if (!inspection) {
      throw new Error('Inspeção não encontrada');
    }

    if (user.role === 'ADMIN' || user.role === 'OPERATOR' || user.isDev) {
      return inspection;
    }

    const plantAccess = user.plantAccess || [];
    if (user.role === 'CLIENT' && plantAccess.includes(inspection.projectId)) {
      return inspection;
    }

    throw new Error('Você não tem permissão para acessar esta inspeção');
  }

  async createInspection(data: Partial<Inspection>): Promise<Inspection> {
    const repo = getInspectionRepository();
    const inspection = new Inspection();
    Object.assign(inspection, data);
    inspection.timestamps = { createdAt: new Date() };
    const saved = await repo.create(inspection);

    // Registrar a inspeção conclui "Planejamento de Execução" e já inicia
    // "Execução do Serviço" (mesma ação cobre as duas etapas do lifecycle).
    // Falha aqui não deve derrubar o registro da inspeção.
    const projectId = saved.projectId || saved.unitId;
    if (projectId) {
      try {
        await this.projectService.advanceStepIfBelow(projectId, 5);
      } catch (error) {
        console.error('⚠️ Falha ao avançar o lifecycle do projeto após criar inspeção:', error);
      }
    }

    return saved;
  }

  /**
   * Atualiza o status de processamento da inspeção (ex: ao concluir o
   * upload das imagens e disparar a IA). Antes desta correção, o status
   * só era atualizado no localStorage do front — nunca chegava ao Firestore.
   */
  async updateStatus(id: string, status: Inspection['status']): Promise<Inspection> {
    if (!VALID_INSPECTION_STATUSES.includes(status)) {
      throw new Error(`Status inválido. Use um de: ${VALID_INSPECTION_STATUSES.join(', ')}`);
    }

    const repo = getInspectionRepository();
    const inspection = await repo.findById(id);
    if (!inspection) {
      throw new Error('Inspeção não encontrada');
    }

    inspection.status = status;
    if (status === 'Concluída') {
      inspection.timestamps.processedAt = new Date();
    }

    return repo.update(inspection);
  }
}
