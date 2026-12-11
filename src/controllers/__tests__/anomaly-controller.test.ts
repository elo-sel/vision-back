import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { Request, Response } from 'express';
import { AnomalyController } from '../anomaly-controller';

const mockGetById = jest.fn<(...args: unknown[]) => Promise<unknown>>();

jest.mock('../../services/anomaly-service', () => ({
  AnomalyService: jest.fn().mockImplementation(() => ({
    getById: mockGetById,
  })),
}));

describe('AnomalyController - getById', () => {
  let controller: AnomalyController;
  let req: Partial<Request> & { user?: unknown };
  let res: { status: jest.Mock<any>; json: jest.Mock<any> };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    controller = new AnomalyController();
    req = { params: { inspectionId: 'insp-1', anomalyId: 'a1' }, user: { role: 'CLIENT', plantAccess: ['proj-1'] } };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
  });

  const call = () => controller.getById(req as Request, res as unknown as Response);

  it('deve repassar o usuário autenticado ao serviço (sem ele não há como checar a usina)', async () => {
    mockGetById.mockResolvedValue({ id: 'a1' });

    await call();

    expect(mockGetById).toHaveBeenCalledWith('insp-1', 'a1', { role: 'CLIENT', plantAccess: ['proj-1'] });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ id: 'a1' });
  });

  it('deve responder 403 quando o serviço negar o acesso à usina', async () => {
    mockGetById.mockRejectedValue(new Error('Você não tem permissão para acessar esta anomalia'));

    await call();

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: 'Você não tem permissão para acessar esta anomalia' });
  });

  it.each(['Inspeção não encontrada', 'Anomalia não encontrada'])('deve responder 404 para "%s"', async (message) => {
    mockGetById.mockRejectedValue(new Error(message));

    await call();

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: message });
  });

  it('deve responder 500 genérico para falhas inesperadas, sem vazar o detalhe', async () => {
    mockGetById.mockRejectedValue(new Error('firestore: deadline exceeded'));

    await call();

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'Falha ao buscar anomalia.' });
  });
});
