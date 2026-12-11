import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { ProjectService } from '../project-service';
import { getProjectRepository as _getProjectRepository } from '../../repositories';

// Mock do repositório
const mockProjectRepo = {
  find: jest.fn(),
  whereIn: jest.fn().mockReturnThis(),
};

jest.mock('../../repositories', () => ({
  getProjectRepository: () => mockProjectRepo,
}));

describe('ProjectService - listProjects', () => {
  let projectService: ProjectService;

  beforeEach(() => {
    projectService = new ProjectService();
    jest.clearAllMocks();
  });

  it('deve retornar todos os projetos se o usuário for ADMIN', async () => {
    const mockUser = { role: 'ADMIN' };
    const mockProjects = [{ id: '1' }, { id: '2' }];
    (mockProjectRepo.find as jest.Mock<any>).mockResolvedValue(mockProjects);

    const result = await projectService.listProjects(mockUser);

    expect(result).toHaveLength(2);
    expect(mockProjectRepo.find).toHaveBeenCalled();
    expect(mockProjectRepo.whereIn).not.toHaveBeenCalled();
  });

  it('deve filtrar projetos por plantAccess se o usuário for CLIENT', async () => {
    const mockUser = { role: 'CLIENT', plantAccess: ['proj-1', 'proj-2'] };
    const mockProjects = [{ id: 'proj-1' }, { id: 'proj-2' }];
    
    (mockProjectRepo.whereIn as jest.Mock<any>).mockReturnThis();
    (mockProjectRepo.find as jest.Mock<any>).mockResolvedValue(mockProjects);

    const result = await projectService.listProjects(mockUser);

    expect(mockProjectRepo.whereIn).toHaveBeenCalledWith('id', ['proj-1', 'proj-2']);
    expect(mockProjectRepo.find).toHaveBeenCalled();
    expect(result).toHaveLength(2);
  });

  it('deve retornar lista vazia se o CLIENT não tiver nenhum plantAccess', async () => {
    const mockUser = { role: 'CLIENT', plantAccess: [] };

    const result = await projectService.listProjects(mockUser);

    expect(result).toEqual([]);
    expect(mockProjectRepo.find).not.toHaveBeenCalled();
  });
});
