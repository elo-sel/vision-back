import { Project } from '../models/project';
import { getProjectRepository } from '../repositories';
import { extractCameraPose } from '../utils/exif';
import { StorageService } from './storage-service';
import { LayoutExtractionService } from './layout-extraction-service';
import { ExtractedLayoutData } from '../types/layout-extraction';

export interface LayoutExtractionResult {
  layoutFileCloudinaryUrl: string;
  extracted: ExtractedLayoutData | null;
  extractionError?: string;
}

export class ProjectService {
  private storageService = new StorageService();
  private layoutExtractionService = new LayoutExtractionService();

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
   * Busca um projeto específico pelo ID
   */
  async getById(id: string): Promise<Project> {
    const project = await getProjectRepository().findById(id);
    if (!project) {
      throw new Error('Projeto não encontrado');
    }
    return project;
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
   * Avança o `currentStep` do projeto automaticamente (Regra 5 do fluxo
   * operacional: Planejamento/Execução/Análise/Relatório/Entrega são
   * disparados pelas telas operacionais, não pelo wizard manual).
   * Nunca retrocede: só aplica se `targetStep` for maior que o atual.
   */
  async advanceStepIfBelow(id: string, targetStep: number): Promise<Project | null> {
    const project = await getProjectRepository().findById(id);
    if (!project) {
      return null;
    }

    if (project.currentStep >= targetStep) {
      return project;
    }

    project.currentStep = targetStep;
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

  /**
   * Envia a foto aérea de referência da usina inteira (Visão Geral da
   * Usina, no front) e extrai a pose da câmera (GPS + altitude + ângulo do
   * gimbal) do XMP da DJI — é essa pose que permite projetar a posição de
   * cada anomalia na foto depois (utils/cameraProjection.ts no front).
   *
   * Só aceita fotos que carreguem esses metadados de voo completos: sem
   * eles não tem como calcular onde uma anomalia cai na imagem, então a
   * foto não serve pra essa função (mesmo que seja uma boa foto da usina).
   */
  async uploadOverviewPhoto(projectId: string, buffer: Buffer): Promise<Project> {
    const project = await getProjectRepository().findById(projectId);
    if (!project) {
      throw new Error('Projeto não encontrado');
    }

    const pose = await extractCameraPose(buffer);
    if (!pose) {
      throw new Error(
        'Esta imagem não tem os metadados de voo necessários (GPS, altitude relativa, ângulo do gimbal). ' +
        'Envie a foto original exportada direto do drone, sem edição/compressão por outro app.'
      );
    }

    const upload = await this.storageService.uploadImage(buffer, `projects/${projectId}/overview_${Date.now()}.jpg`);

    project.overviewPhoto = { url: upload.cloudinaryUrl, cloudinaryUrl: upload.cloudinaryUrl, pose };
    project.timestamps.lastUpdated = new Date();
    return getProjectRepository().update(project);
  }

  /**
   * Envia o PDF de layout (planta de distribuição de strings) para
   * armazenamento e tenta extrair automaticamente os dados agregados da
   * UFV (nome, potência, módulos, strings, inversor) via IA multimodal —
   * ver docs/layout_extraction.md.
   *
   * A extração é sempre best-effort: o upload do arquivo nunca falha por
   * causa dela. Sem GEMINI_API_KEY configurada, ou se a IA falhar por
   * qualquer motivo, `extracted` volta `null` com `extractionError`
   * explicando o motivo — o operador preenche os campos manualmente e
   * segue o cadastro normalmente.
   */
  async extractLayoutFromPdf(projectId: string, buffer: Buffer): Promise<LayoutExtractionResult> {
    const project = await getProjectRepository().findById(projectId);
    if (!project) {
      throw new Error('Projeto não encontrado');
    }

    const upload = await this.storageService.uploadRawFile(buffer, `projects/${projectId}/layouts/layout_${Date.now()}.pdf`);

    if (!this.layoutExtractionService.isConfigured()) {
      return {
        layoutFileCloudinaryUrl: upload.cloudinaryUrl,
        extracted: null,
        extractionError: 'Extração automática de layout não está configurada (GEMINI_API_KEY ausente) — preencha os campos manualmente.',
      };
    }

    try {
      const extracted = await this.layoutExtractionService.extract(buffer);
      return { layoutFileCloudinaryUrl: upload.cloudinaryUrl, extracted };
    } catch (error) {
      console.error('⚠️ Falha na extração automática de layout:', error);
      return {
        layoutFileCloudinaryUrl: upload.cloudinaryUrl,
        extracted: null,
        extractionError: error instanceof Error ? error.message : 'Falha ao extrair dados do layout.',
      };
    }
  }

  /**
   * Lista projetos com base no papel e permissões do usuário
   */
  async listProjects(user: any): Promise<Project[]> {
    const repo = getProjectRepository();

    // 1. ADMIN, OPERATOR ou Bypass de Dev vêem todos os projetos
    if (user.role === 'ADMIN' || user.role === 'OPERATOR' || user.isDev) {
      return repo.find();
    }

    // 2. CLIENT vê apenas projetos permitidos no plantAccess
    if (user.role === 'CLIENT') {
      const plantAccess = user.plantAccess || [];
      
      if (plantAccess.length === 0) {
        return [];
      }

      // Firestore/Fireorm: whereIn tem limite de 30 IDs, mas para a fase atual atende
      return repo.whereIn('id', plantAccess).find();
    }

    return [];
  }
}
