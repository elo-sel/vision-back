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

  const admin = { role: 'ADMIN' };

  it('deve retornar a anomalia quando inspeção e anomalia existem', async () => {
    const inspection = makeInspection();
    const mockAnomaly = { id: 'a1', projectId: 'proj-1', type: 'Ponto Quente' } as any;
    (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(inspection);
    (inspection.anomalies.findById as jest.Mock<any>).mockResolvedValue(mockAnomaly);

    const result = await anomalyService.getById('insp-1', 'a1', admin);

    expect(result).toBe(mockAnomaly);
  });

  it('deve lançar erro se a inspeção não existir', async () => {
    (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(null);

    await expect(anomalyService.getById('inexistente', 'a1', admin))
      .rejects.toThrow('Inspeção não encontrada');
  });

  it('deve lançar erro se a anomalia não existir', async () => {
    const inspection = makeInspection();
    (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(inspection);
    (inspection.anomalies.findById as jest.Mock<any>).mockResolvedValue(null);

    await expect(anomalyService.getById('insp-1', 'inexistente', admin))
      .rejects.toThrow('Anomalia não encontrada');
  });

  describe('autorização por usina (Regra 3 — isolamento Operador vs. Cliente)', () => {
    const mockAnomaly = { id: 'a1', projectId: 'proj-1', type: 'Ponto Quente' } as any;

    // Prepara o repositório com uma inspeção da usina `proj-1`
    const arrange = (inspectionOverrides: Record<string, unknown> = {}) => {
      const inspection = makeInspection(inspectionOverrides);
      (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(inspection);
      (inspection.anomalies.findById as jest.Mock<any>).mockResolvedValue(mockAnomaly);
      return inspection;
    };

    it.each([
      ['ADMIN', { role: 'ADMIN' }],
      ['OPERATOR', { role: 'OPERATOR' }],
      ['bypass de desenvolvedor', { role: 'ADMIN', isDev: true }],
    ])('deve liberar para %s mesmo sem plantAccess', async (_nome, user) => {
      arrange();

      await expect(anomalyService.getById('insp-1', 'a1', user)).resolves.toBe(mockAnomaly);
    });

    it('deve liberar CLIENT quando a usina da inspeção está em plantAccess', async () => {
      arrange();

      const result = await anomalyService.getById('insp-1', 'a1', { role: 'CLIENT', plantAccess: ['proj-1'] });

      expect(result).toBe(mockAnomaly);
    });

    it('deve liberar CLIENT em inspeção legada que referencia a usina só por unitId', async () => {
      arrange({ projectId: undefined, unitId: 'proj-1' });

      const result = await anomalyService.getById('insp-1', 'a1', { role: 'CLIENT', plantAccess: ['proj-1'] });

      expect(result).toBe(mockAnomaly);
    });

    it('deve negar CLIENT quando a usina da inspeção NÃO está em plantAccess', async () => {
      const inspection = arrange();

      await expect(
        anomalyService.getById('insp-1', 'a1', { role: 'CLIENT', plantAccess: ['outra-usina'] })
      ).rejects.toThrow('permissão');

      // Não pode nem consultar a anomalia antes de autorizar
      expect(inspection.anomalies.findById).not.toHaveBeenCalled();
    });

    it.each([
      ['plantAccess vazio', { role: 'CLIENT', plantAccess: [] }],
      ['plantAccess ausente', { role: 'CLIENT' }],
      ['papel desconhecido', { role: 'GUEST', plantAccess: ['proj-1'] }],
      ['papel ausente', { plantAccess: ['proj-1'] }],
    ])('deve negar por padrão com %s', async (_nome, user) => {
      arrange();

      await expect(anomalyService.getById('insp-1', 'a1', user)).rejects.toThrow('permissão');
    });

    it('deve negar quando não há usuário na requisição', async () => {
      arrange();

      await expect(anomalyService.getById('insp-1', 'a1', undefined)).rejects.toThrow('permissão');
    });

    it('não deve liberar CLIENT quando a inspeção não tem usina nenhuma', async () => {
      arrange({ projectId: undefined, unitId: undefined });

      await expect(
        anomalyService.getById('insp-1', 'a1', { role: 'CLIENT', plantAccess: [''] })
      ).rejects.toThrow('permissão');
    });

    it('deve manter "Inspeção não encontrada" para CLIENT quando a inspeção não existe', async () => {
      (mockInspectionRepo.findById as jest.Mock<any>).mockResolvedValue(null);

      await expect(
        anomalyService.getById('inexistente', 'a1', { role: 'CLIENT', plantAccess: ['proj-1'] })
      ).rejects.toThrow('Inspeção não encontrada');
    });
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
