import { Project } from '../models/project';
import { getProjectRepository } from '../repositories';

export class ProjectService {
  /**
   * Inicializa um novo projeto (Etapa 0)
   */
  async createProject(data: Partial<Project>): Promise<Project> {
    const project = new Project();
    project.name = data.name || 'Novo Projeto';
    project.assetType = data.assetType || 'UFV';
    project.currentStep = 0;
    project.subUnits = [];
    project.timestamps = {
      createdAt: new Date(),
      lastUpdated: new Date()
    };

    return getProjectRepository().create(project);
  }

  /**
   * Atualiza o progresso do projeto no Stepper
   */
  async updateStep(id: string, step: number, data: any): Promise<Project> {
    const project = await getProjectRepository().findById(id);
    if (!project) {
      throw new Error('Projeto não encontrado');
    }

    project.currentStep = step;
    
    // Mesclar dados específicos da etapa se fornecidos
    if (data.financials) project.financials = { ...project.financials, ...data.financials };
    if (data.execution) project.execution = { ...project.execution, ...data.execution };
    
    project.timestamps.lastUpdated = new Date();

    return getProjectRepository().update(project);
  }

  /**
   * Adiciona uma nova Sub-Usina (Etapa 2)
   */
  async addSubUnit(projectId: string, subUnitData: any): Promise<Project> {
    const project = await getProjectRepository().findById(projectId);
    if (!project) {
      throw new Error('Projeto não encontrado');
    }

    if (!project.subUnits) project.subUnits = [];
    
    project.subUnits.push({
      id: `unit-${Date.now()}`,
      ...subUnitData
    });

    project.timestamps.lastUpdated = new Date();
    return getProjectRepository().update(project);
  }
}
