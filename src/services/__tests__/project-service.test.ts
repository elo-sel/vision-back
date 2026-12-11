import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { ProjectService } from '../project-service';
import { getProjectRepository as _getProjectRepository } from '../../repositories';
import { Project as _Project } from '../../models/project';
import { extractCameraPose } from '../../utils/exif';

// Mock do repositório do FireORM
const mockProjectRepo = {
  create: jest.fn(),
  findById: jest.fn(),
  update: jest.fn(),
};

jest.mock('../../repositories', () => ({
  getProjectRepository: () => mockProjectRepo,
}));

jest.mock('../../utils/exif');
const mockedExtractCameraPose = extractCameraPose as jest.MockedFunction<typeof extractCameraPose>;

const uploadImageMock = jest.fn() as any;
const uploadRawFileMock = jest.fn() as any;
jest.mock('../storage-service', () => ({
  StorageService: jest.fn().mockImplementation(() => ({ uploadImage: uploadImageMock, uploadRawFile: uploadRawFileMock })),
}));

const isLayoutConfiguredMock = jest.fn() as any;
const extractLayoutMock = jest.fn() as any;
jest.mock('../layout-extraction-service', () => ({
  LayoutExtractionService: jest.fn().mockImplementation(() => ({
    isConfigured: isLayoutConfiguredMock,
    extract: extractLayoutMock,
  })),
}));

describe('ProjectService', () => {
  let projectService: ProjectService;

  beforeEach(() => {
    projectService = new ProjectService();
    jest.clearAllMocks();
  });

  describe('createProject', () => {
    it('deve criar um projeto com sucesso', async () => {
      const mockProjectData = { name: 'Usina Teste', assetType: 'UFV' } as any;
      (mockProjectRepo.create as jest.Mock<any>).mockResolvedValue({ ...mockProjectData, id: '123' });

      const result = await projectService.createProject(mockProjectData);

      expect(result.id).toBe('123');
      expect(mockProjectRepo.create).toHaveBeenCalled();
    });

    it('deve lançar erro se falhar na criação', async () => {
      (mockProjectRepo.create as jest.Mock<any>).mockRejectedValue(new Error('Erro no Firestore'));

      await expect(projectService.createProject({ name: 'Erro' } as any))
        .rejects.toThrow('Erro no Firestore');
    });
  });

  describe('updateStep', () => {
    it('deve atualizar o step de um projeto', async () => {
      const mockProject = { id: '123', currentStep: 0, timestamps: {} } as any;
      (mockProjectRepo.findById as jest.Mock<any>).mockResolvedValue(mockProject);
      (mockProjectRepo.update as jest.Mock<any>).mockResolvedValue({ ...mockProject, currentStep: 1 });

      const result = await projectService.updateStep('123', 1, {});

      expect(result.currentStep).toBe(1);
      expect(mockProjectRepo.update).toHaveBeenCalled();
    });
  });

  describe('advanceStepIfBelow', () => {
    it('deve avançar o currentStep quando o alvo é maior que o atual', async () => {
      const mockProject = { id: '123', currentStep: 3, timestamps: { lastUpdated: null } } as any;
      (mockProjectRepo.findById as jest.Mock<any>).mockResolvedValue(mockProject);
      (mockProjectRepo.update as jest.Mock<any>).mockImplementation((p: any) => Promise.resolve(p));

      const result = await projectService.advanceStepIfBelow('123', 5);

      expect(result?.currentStep).toBe(5);
      expect(mockProjectRepo.update).toHaveBeenCalled();
    });

    it('não deve retroceder o currentStep quando o alvo é menor ou igual ao atual', async () => {
      const mockProject = { id: '123', currentStep: 7, timestamps: {} } as any;
      (mockProjectRepo.findById as jest.Mock<any>).mockResolvedValue(mockProject);

      const result = await projectService.advanceStepIfBelow('123', 5);

      expect(result?.currentStep).toBe(7);
      expect(mockProjectRepo.update).not.toHaveBeenCalled();
    });

    it('deve retornar null se o projeto não existir', async () => {
      (mockProjectRepo.findById as jest.Mock<any>).mockResolvedValue(null);

      const result = await projectService.advanceStepIfBelow('inexistente', 5);

      expect(result).toBeNull();
      expect(mockProjectRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('uploadOverviewPhoto', () => {
    const mockPose = {
      lat: -20.3670829, lng: -45.6534635, relativeAltitude: 58,
      gimbalYaw: -135.6, gimbalPitch: -26.1, gimbalRoll: 0,
      focalLength35mm: 24, imageWidth: 4056, imageHeight: 3040,
    };

    beforeEach(() => {
      uploadImageMock.mockResolvedValue({ firebaseUrl: '', cloudinaryUrl: 'https://cloudinary.com/overview.jpg' });
    });

    it('extrai a pose e salva a foto de referência no projeto', async () => {
      mockedExtractCameraPose.mockResolvedValue(mockPose);
      const mockProject = { id: '123', timestamps: {} } as any;
      (mockProjectRepo.findById as jest.Mock<any>).mockResolvedValue(mockProject);
      (mockProjectRepo.update as jest.Mock<any>).mockImplementation((p: any) => Promise.resolve(p));

      const result = await projectService.uploadOverviewPhoto('123', Buffer.from('foto'));

      expect(result.overviewPhoto).toEqual({
        url: 'https://cloudinary.com/overview.jpg',
        cloudinaryUrl: 'https://cloudinary.com/overview.jpg',
        pose: mockPose,
      });
    });

    it('lança erro claro quando a imagem não tem os metadados de voo necessários', async () => {
      mockedExtractCameraPose.mockResolvedValue(null);
      (mockProjectRepo.findById as jest.Mock<any>).mockResolvedValue({ id: '123', timestamps: {} } as any);

      await expect(projectService.uploadOverviewPhoto('123', Buffer.from('foto')))
        .rejects.toThrow('metadados de voo necessários');
      expect(uploadImageMock).not.toHaveBeenCalled(); // não desperdiça upload se a pose já falhou
    });

    it('lança erro se o projeto não existir', async () => {
      (mockProjectRepo.findById as jest.Mock<any>).mockResolvedValue(null);

      await expect(projectService.uploadOverviewPhoto('inexistente', Buffer.from('foto')))
        .rejects.toThrow('Projeto não encontrado');
    });
  });

  describe('extractLayoutFromPdf', () => {
    beforeEach(() => {
      uploadRawFileMock.mockResolvedValue({ firebaseUrl: '', cloudinaryUrl: 'https://cloudinary.com/layout.pdf' });
      (mockProjectRepo.findById as jest.Mock<any>).mockResolvedValue({ id: '123', timestamps: {} } as any);
    });

    it('sempre sobe o PDF, mesmo sem GEMINI_API_KEY configurada (upload nunca depende da IA)', async () => {
      isLayoutConfiguredMock.mockReturnValue(false);

      const result = await projectService.extractLayoutFromPdf('123', Buffer.from('pdf'));

      expect(uploadRawFileMock).toHaveBeenCalled();
      expect(result.layoutFileCloudinaryUrl).toBe('https://cloudinary.com/layout.pdf');
      expect(result.extracted).toBeNull();
      expect(result.extractionError).toMatch(/não está configurada/);
      expect(extractLayoutMock).not.toHaveBeenCalled();
    });

    it('retorna os dados extraídos quando a IA está configurada e responde com sucesso', async () => {
      isLayoutConfiguredMock.mockReturnValue(true);
      extractLayoutMock.mockResolvedValue({ name: 'UFV Teste', capacity: '1.32', moduleCount: '2016', stringCount: '72' });

      const result = await projectService.extractLayoutFromPdf('123', Buffer.from('pdf'));

      expect(result.extracted).toEqual({ name: 'UFV Teste', capacity: '1.32', moduleCount: '2016', stringCount: '72' });
      expect(result.extractionError).toBeUndefined();
    });

    it('não deixa a extração falhar o upload — captura o erro e devolve extractionError', async () => {
      isLayoutConfiguredMock.mockReturnValue(true);
      extractLayoutMock.mockRejectedValue(new Error('quota excedida'));

      const result = await projectService.extractLayoutFromPdf('123', Buffer.from('pdf'));

      expect(result.layoutFileCloudinaryUrl).toBe('https://cloudinary.com/layout.pdf');
      expect(result.extracted).toBeNull();
      expect(result.extractionError).toBe('quota excedida');
    });

    it('lança erro se o projeto não existir', async () => {
      (mockProjectRepo.findById as jest.Mock<any>).mockResolvedValue(null);

      await expect(projectService.extractLayoutFromPdf('inexistente', Buffer.from('pdf')))
        .rejects.toThrow('Projeto não encontrado');
    });
  });
});
