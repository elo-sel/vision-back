import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { AnomalyService } from '../anomaly-service';

const mockInspectionRepo = {
  findById: jest.fn(),
  whereEqualTo: jest.fn(),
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

// Helper: monta uma inspeção mockada com subcoleção `anomalies`
const makeInspection = (overrides: Record<string, unknown> = {}) => ({
  id: 'insp-1',
  projectId: 'proj-1',
  anomalies: {
    findById: jest.fn(),
    update: jest.fn(),
    find: jest.fn(),
  },
  ...overrides,
});

describe('AnomalyService - updateStatus', () => {
  let anomalyService: AnomalyService;

  beforeEach(() => {
    anomalyService = new AnomalyService();
    jest.clearAllMocks();
  });

  it('deve atualizar o status e avançar o lifecycle do projeto quando sair de Pendente', async () => {
    const inspection = makeInspection();
    const mockAnomaly = { id: 'a1', projectId: 'proj-1', status: 'Pendente' } as any;
    (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(inspection);
    (inspection.anomalies.findById as jest.Mock<any>).mockResolvedValue(mockAnomaly);
    (inspection.anomalies.update as jest.Mock<any>).mockImplementation((a: any) => Promise.resolve(a));

    const result = await anomalyService.updateStatus('insp-1', 'a1', 'Resolvido');

    expect(result.status).toBe('Resolvido');
    expect(advanceStepIfBelowMock).toHaveBeenCalledWith('proj-1', 7);
  });

  it('não deve avançar o lifecycle se o status continuar Pendente', async () => {
    const inspection = makeInspection();
    const mockAnomaly = { id: 'a1', projectId: 'proj-1', status: 'Pendente' } as any;
    (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(inspection);
    (inspection.anomalies.findById as jest.Mock<any>).mockResolvedValue(mockAnomaly);
    (inspection.anomalies.update as jest.Mock<any>).mockImplementation((a: any) => Promise.resolve(a));

    await anomalyService.updateStatus('insp-1', 'a1', 'Pendente');

    expect(advanceStepIfBelowMock).not.toHaveBeenCalled();
  });

  it('deve rejeitar status inválido', async () => {
    await expect(anomalyService.updateStatus('insp-1', 'a1', 'Status Inexistente' as any))
      .rejects.toThrow('Status inválido');
  });

  it('deve lançar erro se a inspeção não existir', async () => {
    (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(null);

    await expect(anomalyService.updateStatus('inexistente', 'a1', 'Resolvido'))
      .rejects.toThrow('Inspeção não encontrada');
  });

  it('deve lançar erro se a anomalia não existir', async () => {
    const inspection = makeInspection();
    (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(inspection);
    (inspection.anomalies.findById as jest.Mock<any>).mockResolvedValue(null);

    await expect(anomalyService.updateStatus('insp-1', 'inexistente', 'Resolvido'))
      .rejects.toThrow('Anomalia não encontrada');
  });
});

describe('AnomalyService - getById', () => {
  let anomalyService: AnomalyService;

  beforeEach(() => {
    anomalyService = new AnomalyService();
    jest.clearAllMocks();
  });

  it('deve retornar a anomalia quando inspeção e anomalia existem', async () => {
    const inspection = makeInspection();
    const mockAnomaly = { id: 'a1', projectId: 'proj-1', type: 'Ponto Quente' } as any;
    (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(inspection);
    (inspection.anomalies.findById as jest.Mock<any>).mockResolvedValue(mockAnomaly);

    const result = await anomalyService.getById('insp-1', 'a1');

    expect(result).toBe(mockAnomaly);
  });

  it('deve lançar erro se a inspeção não existir', async () => {
    (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(null);

    await expect(anomalyService.getById('inexistente', 'a1'))
      .rejects.toThrow('Inspeção não encontrada');
  });

  it('deve lançar erro se a anomalia não existir', async () => {
    const inspection = makeInspection();
    (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(inspection);
    (inspection.anomalies.findById as jest.Mock<any>).mockResolvedValue(null);

    await expect(anomalyService.getById('insp-1', 'inexistente'))
      .rejects.toThrow('Anomalia não encontrada');
  });
});

describe('AnomalyService - listByProject', () => {
  let anomalyService: AnomalyService;

  beforeEach(() => {
    anomalyService = new AnomalyService();
    jest.clearAllMocks();
  });

  it('deve agregar as anomalias de todas as inspeções do projeto (por projectId e unitId)', async () => {
    const inspectionA = makeInspection({ id: 'insp-a' });
    const inspectionB = makeInspection({ id: 'insp-b' });
    (inspectionA.anomalies.find as jest.Mock<any>).mockResolvedValue([{ id: 'anom-1' }]);
    (inspectionB.anomalies.find as jest.Mock<any>).mockResolvedValue([{ id: 'anom-2' }, { id: 'anom-3' }]);

    (mockInspectionRepo.whereEqualTo as jest.Mock<any>).mockImplementation((field: string) => ({
      find: () => Promise.resolve(field === 'projectId' ? [inspectionA] : [inspectionB]),
    }));

    const result = await anomalyService.listByProject('proj-1');

    expect(result.map(a => a.id).sort()).toEqual(['anom-1', 'anom-2', 'anom-3']);
  });

  it('não deve duplicar inspeções que aparecem nas duas buscas (projectId e unitId)', async () => {
    const inspection = makeInspection({ id: 'insp-1' });
    (inspection.anomalies.find as jest.Mock<any>).mockResolvedValue([{ id: 'anom-1' }]);

    (mockInspectionRepo.whereEqualTo as jest.Mock<any>).mockReturnValue({
      find: () => Promise.resolve([inspection]),
    });

    const result = await anomalyService.listByProject('proj-1');

    expect(result).toHaveLength(1);
  });
});
