import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { Request, Response } from 'express';
import { AnomalyController } from '../anomaly-controller';

/**
 * Regressão do isolamento Operador vs. Cliente (Regra 3) em
 * GET /api/inspections/:inspectionId/anomalies/:anomalyId.
 *
 * O accessControlMiddleware só valida `:id`/`:projectId`; nesta rota ele deixa
 * o CLIENT passar, então quem barra é o serviço. Aqui o controller roda com o
 * AnomalyService REAL (só o repositório do Firestore é simulado), para provar
 * que a junção das camadas responde 403 e não vaza a anomalia.
 */

const mockInspectionRepo = { findById: jest.fn<(id: string) => Promise<unknown>>(), whereEqualTo: jest.fn() };

jest.mock('../../repositories', () => ({
  getInspectionRepository: () => mockInspectionRepo,
}));

jest.mock('../../services/project-service', () => ({
  ProjectService: jest.fn().mockImplementation(() => ({ advanceStepIfBelow: jest.fn() })),
}));

const secretAnomaly = { id: 'a1', type: 'Módulo Trincado', projectId: 'usina-de-outro-cliente' };

describe('GET /inspections/:inspectionId/anomalies/:anomalyId — isolamento por usina', () => {
  let controller: AnomalyController;
  let res: { status: jest.Mock<any>; json: jest.Mock<any> };
  let anomalyLookup: jest.Mock<(id: string) => Promise<unknown>>;

  const request = (user: unknown): Request =>
    ({ params: { inspectionId: 'insp-1', anomalyId: 'a1' }, user } as unknown as Request);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    controller = new AnomalyController();
    res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    anomalyLookup = jest.fn<(id: string) => Promise<unknown>>().mockResolvedValue(secretAnomaly);
    mockInspectionRepo.findById.mockResolvedValue({
      id: 'insp-1',
      projectId: 'usina-de-outro-cliente',
      anomalies: { findById: anomalyLookup },
    });
  });

  it('CLIENT de OUTRA usina recebe 403 e a anomalia nem é consultada', async () => {
    await controller.getById(request({ role: 'CLIENT', plantAccess: ['minha-usina'] }), res as unknown as Response);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(anomalyLookup).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'a1' }));
  });

  it('CLIENT sem plantAccess recebe 403', async () => {
    await controller.getById(request({ role: 'CLIENT' }), res as unknown as Response);

    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('requisição sem usuário recebe 403', async () => {
    await controller.getById(request(undefined), res as unknown as Response);

    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('CLIENT da usina da inspeção recebe 200 com a anomalia', async () => {
    await controller.getById(
      request({ role: 'CLIENT', plantAccess: ['usina-de-outro-cliente'] }),
      res as unknown as Response
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(secretAnomaly);
  });

  it('OPERATOR recebe 200 em qualquer usina', async () => {
    await controller.getById(request({ role: 'OPERATOR' }), res as unknown as Response);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(secretAnomaly);
  });
});
