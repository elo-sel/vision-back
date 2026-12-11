import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { InspectionService } from '../inspection-service';

const mockInspectionRepo = {
  find: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
};

jest.mock('../../repositories', () => ({
  getInspectionRepository: () => mockInspectionRepo,
}));

const advanceStepIfBelowMock = jest.fn() as any;
jest.mock('../project-service', () => ({
  ProjectService: jest.fn().mockImplementation(() => ({
    advanceStepIfBelow: advanceStepIfBelowMock,
  })),
}));

describe('InspectionService - createInspection', () => {
  let inspectionService: InspectionService;

  beforeEach(() => {
    inspectionService = new InspectionService();
    jest.clearAllMocks();
  });

  it('deve criar a inspeção e avançar o lifecycle do projeto (Planejamento + Execução)', async () => {
    (mockInspectionRepo.create as jest.Mock<any>).mockImplementation((i: any) => Promise.resolve({ ...i, id: 'insp-1' }));

    const result = await inspectionService.createInspection({ unitId: 'proj-1', unitName: 'UFV Teste' } as any);

    expect(result.id).toBe('insp-1');
    expect(advanceStepIfBelowMock).toHaveBeenCalledWith('proj-1', 5);
  });

  it('não deve derrubar a criação da inspeção se o avanço do lifecycle falhar', async () => {
    (mockInspectionRepo.create as jest.Mock<any>).mockImplementation((i: any) => Promise.resolve({ ...i, id: 'insp-1' }));
    advanceStepIfBelowMock.mockRejectedValue(new Error('Firestore indisponível'));

    await expect(
      inspectionService.createInspection({ unitId: 'proj-1' } as any)
    ).resolves.toMatchObject({ id: 'insp-1' });
  });
});

describe('InspectionService - updateStatus', () => {
  let inspectionService: InspectionService;

  beforeEach(() => {
    inspectionService = new InspectionService();
    jest.clearAllMocks();
  });

  it('deve persistir o novo status no Firestore', async () => {
    const mockInspection = { id: 'insp-1', status: 'Aguardando Upload', timestamps: { createdAt: new Date() } } as any;
    (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(mockInspection);
    (mockInspectionRepo.update as jest.Mock<any>).mockImplementation((i: any) => Promise.resolve(i));

    const result = await inspectionService.updateStatus('insp-1', 'Em Processamento');

    expect(result.status).toBe('Em Processamento');
    expect(mockInspectionRepo.update).toHaveBeenCalled();
  });

  it('deve registrar processedAt ao concluir a inspeção', async () => {
    const mockInspection = { id: 'insp-1', status: 'Em Processamento', timestamps: { createdAt: new Date() } } as any;
    (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(mockInspection);
    (mockInspectionRepo.update as jest.Mock<any>).mockImplementation((i: any) => Promise.resolve(i));

    const result = await inspectionService.updateStatus('insp-1', 'Concluída');

    expect(result.timestamps.processedAt).toBeInstanceOf(Date);
  });

  it('deve rejeitar status inválido', async () => {
    await expect(inspectionService.updateStatus('insp-1', 'Status Inexistente' as any))
      .rejects.toThrow('Status inválido');
  });

  it('deve lançar erro se a inspeção não existir', async () => {
    (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(null);

    await expect(inspectionService.updateStatus('inexistente', 'Em Processamento'))
      .rejects.toThrow('Inspeção não encontrada');
  });
});
