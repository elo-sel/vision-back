import { Inspection } from '../models/inspection';
import { getInspectionRepository } from '../repositories';
import { ProjectService } from './project-service';

const VALID_INSPECTION_STATUSES: Inspection['status'][] = ['Aguardando Upload', 'Em Processamento', 'Concluída'];

// O operador `in` do Firestore aceita poucos valores por consulta (10 nas
// versões mais restritivas): consultamos em lotes desse tamanho.
const FIRESTORE_IN_LIMIT = 10;

/** Recorte do usuário autenticado (`req.user`) que importa para listar inspeções. */
export interface InspectionListUser {
  role?: string;
  plantAccess?: string[];
}

export class InspectionService {
  private projectService: ProjectService;

  constructor() {
    this.projectService = new ProjectService();
  }

  /**
   * Equipe operacional (ADMIN/OPERATOR) vê tudo; CLIENT vê só as inspeções das
   * usinas em `plantAccess` (Regra 3 — isolamento Operador vs. Cliente).
   * Qualquer outro caso (sem usuário, papel desconhecido, CLIENT sem usinas)
   * nega por padrão e devolve lista vazia.
   */
  async listInspections(user: InspectionListUser | undefined): Promise<Inspection[]> {
    if (user?.role === 'ADMIN' || user?.role === 'OPERATOR') {
      return getInspectionRepository().find();
    }

    if (user?.role === 'CLIENT' && Array.isArray(user.plantAccess) && user.plantAccess.length > 0) {
      return this.listByPlants(user.plantAccess);
    }

    return [];
  }

  private async listByPlants(plantIds: string[]): Promise<Inspection[]> {
    const repo = getInspectionRepository();
    const uniquePlantIds = Array.from(new Set(plantIds));

    const queries: Promise<Inspection[]>[] = [];
    for (let start = 0; start < uniquePlantIds.length; start += FIRESTORE_IN_LIMIT) {
      const batch = uniquePlantIds.slice(start, start + FIRESTORE_IN_LIMIT);
      // `projectId` é o campo correto; `unitId` é a referência legada à usina
      // (mesma convenção do AnomalyService.listByProject).
      queries.push(repo.whereIn('projectId', batch).find());
      queries.push(repo.whereIn('unitId', batch).find());
    }

    const inspections = (await Promise.all(queries)).flat();
    // Uma inspeção pode casar nas duas consultas: deduplica por id
    return Array.from(new Map(inspections.map(inspection => [inspection.id, inspection])).values());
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
