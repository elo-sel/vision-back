import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { InspectionService } from '../inspection-service';

const mockInspectionRepo = {
  find: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  whereIn: jest.fn(),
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

type FakeInspection = { id: string; projectId?: string; unitId?: string };

// Base em memória: o `whereIn` simulado filtra de verdade, então os testes
// conferem o RESULTADO (quais inspeções voltam) e não só as chamadas.
const makeFakeDatabase = (rows: FakeInspection[]) => {
  mockInspectionRepo.find.mockImplementation(async () => rows);
  mockInspectionRepo.whereIn.mockImplementation((field: any, values: any) => ({
    find: async () => rows.filter(row => values.includes((row as Record<string, unknown>)[field])),
  }));
};

describe('InspectionService - listInspections', () => {
  let inspectionService: InspectionService;

  const rows: FakeInspection[] = [
    { id: 'i1', projectId: 'usina-a' },
    { id: 'i2', projectId: 'usina-b' },
    { id: 'i3', projectId: 'usina-c' },
    { id: 'i4', unitId: 'usina-a' }, // inspeção legada: usina referenciada só por unitId
    { id: 'i5', projectId: 'usina-a', unitId: 'usina-a' }, // casa nas duas consultas: não pode duplicar
  ];

  beforeEach(() => {
    inspectionService = new InspectionService();
    jest.clearAllMocks();
    makeFakeDatabase(rows);
  });

  const ids = (list: Array<{ id: string }>) => list.map(item => item.id).sort();

  it.each([
    ['ADMIN', { role: 'ADMIN' }],
    ['OPERATOR', { role: 'OPERATOR' }],
    ['bypass de desenvolvedor', { role: 'ADMIN', isDev: true }],
  ])('deve listar todas as inspeções para %s', async (_nome, user) => {
    const result = await inspectionService.listInspections(user);

    expect(ids(result)).toEqual(['i1', 'i2', 'i3', 'i4', 'i5']);
    expect(mockInspectionRepo.whereIn).not.toHaveBeenCalled();
  });

  it('deve listar para CLIENT só as inspeções das usinas em plantAccess (Regra 3)', async () => {
    const result = await inspectionService.listInspections({ role: 'CLIENT', plantAccess: ['usina-a', 'usina-b'] });

    expect(ids(result)).toEqual(['i1', 'i2', 'i4', 'i5']);
    expect(ids(result)).not.toContain('i3'); // usina-c é de outro cliente
  });

  it('deve incluir a inspeção legada (só unitId) e não duplicar a que casa por projectId e unitId', async () => {
    const result = await inspectionService.listInspections({ role: 'CLIENT', plantAccess: ['usina-a'] });

    expect(ids(result)).toEqual(['i1', 'i4', 'i5']);
    expect(result.filter(item => item.id === 'i5')).toHaveLength(1);
  });

  it('deve devolver lista vazia para CLIENT com plantAccess sem nenhuma inspeção', async () => {
    const result = await inspectionService.listInspections({ role: 'CLIENT', plantAccess: ['usina-sem-inspecao'] });

    expect(result).toEqual([]);
  });

  it.each([
    ['plantAccess vazio', { role: 'CLIENT', plantAccess: [] }],
    ['plantAccess ausente', { role: 'CLIENT' }],
  ])('deve devolver [] sem consultar o banco para CLIENT com %s', async (_nome, user) => {
    // O Firestore rejeita `in` com lista vazia, então nem pode chegar a consultar
    const result = await inspectionService.listInspections(user);

    expect(result).toEqual([]);
    expect(mockInspectionRepo.whereIn).not.toHaveBeenCalled();
    expect(mockInspectionRepo.find).not.toHaveBeenCalled();
  });

  it.each([
    ['sem usuário', undefined],
    ['papel desconhecido', { role: 'GUEST', plantAccess: ['usina-a'] }],
    ['sem papel', { plantAccess: ['usina-a'] }],
  ])('deve negar por padrão (%s)', async (_nome, user) => {
    const result = await inspectionService.listInspections(user);

    expect(result).toEqual([]);
    expect(mockInspectionRepo.find).not.toHaveBeenCalled();
    expect(mockInspectionRepo.whereIn).not.toHaveBeenCalled();
  });

  it('deve consultar em lotes de até 10 IDs (limite do `in` do Firestore)', async () => {
    const plantAccess = Array.from({ length: 25 }, (_, index) => `usina-${index}`);

    await inspectionService.listInspections({ role: 'CLIENT', plantAccess });

    const calls = mockInspectionRepo.whereIn.mock.calls as Array<[string, string[]]>;
    // 25 IDs => 3 lotes, e cada lote é consultado por projectId e por unitId
    expect(calls).toHaveLength(6);
    expect(Math.max(...calls.map(([, values]) => values.length))).toBeLessThanOrEqual(10);
    expect(calls.filter(([field]) => field === 'projectId')).toHaveLength(3);
    expect(calls.filter(([field]) => field === 'unitId')).toHaveLength(3);
    // nenhum ID fica de fora
    const coveredIds = new Set(calls.flatMap(([, values]) => values));
    expect(coveredIds).toEqual(new Set(plantAccess));
  });
});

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
