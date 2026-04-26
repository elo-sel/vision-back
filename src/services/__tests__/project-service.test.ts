import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { ProjectService } from '../project-service';
import { getProjectRepository } from '../../repositories';
import { Project } from '../../models/project';

// Mock do repositório do FireORM
const mockProjectRepo = {
  create: jest.fn(),
  findById: jest.fn(),
  update: jest.fn(),
};

jest.mock('../../repositories', () => ({
  getProjectRepository: () => mockProjectRepo,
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
});
