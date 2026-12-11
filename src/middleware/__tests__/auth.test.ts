import { jest, describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { Request, Response, NextFunction } from 'express';

const mockVerifyIdToken = jest.fn<(token: string) => Promise<Record<string, unknown>>>();

jest.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ verifyIdToken: mockVerifyIdToken }),
}));

import { authMiddleware, isDevBypassEnabled } from '../auth';

const ENV_KEYS = ['USER_DEV', 'PASSWORD_DEV', 'NODE_ENV'] as const;

describe('authMiddleware', () => {
  const envOriginal: Record<string, string | undefined> = {};
  let mockResponse: { status: jest.Mock; json: jest.Mock };
  let nextFunction: jest.Mock;

  const buildRequest = (headers: Record<string, string> = {}): Request =>
    ({ headers } as unknown as Request);

  const run = async (req: Request): Promise<void> => {
    await authMiddleware(req, mockResponse as unknown as Response, nextFunction as unknown as NextFunction);
  };

  beforeEach(() => {
    // O auth.ts carrega o .env real (dotenv) ao ser importado: cada teste define o ambiente do zero.
    ENV_KEYS.forEach((key) => {
      envOriginal[key] = process.env[key];
      delete process.env[key];
    });
    mockResponse = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    nextFunction = jest.fn();
    mockVerifyIdToken.mockReset();
  });

  afterEach(() => {
    ENV_KEYS.forEach((key) => {
      if (envOriginal[key] === undefined) delete process.env[key];
      else process.env[key] = envOriginal[key];
    });
  });

  describe('bypass de desenvolvedor', () => {
    it('NÃO deve liberar requisição sem headers quando USER_DEV/PASSWORD_DEV não estão definidos', async () => {
      await run(buildRequest());

      expect(nextFunction).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(401);
    });

    it('NÃO deve liberar requisição quando USER_DEV/PASSWORD_DEV são strings vazias e os headers também', async () => {
      process.env.USER_DEV = '';
      process.env.PASSWORD_DEV = '';

      await run(buildRequest({ 'x-dev-user': '', 'x-dev-password': '' }));

      expect(nextFunction).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(401);
    });

    it('deve liberar como ADMIN/isDev com credenciais corretas fora de produção', async () => {
      process.env.NODE_ENV = 'development';
      process.env.USER_DEV = 'dev-user';
      process.env.PASSWORD_DEV = 'dev-pass';
      const req = buildRequest({ 'x-dev-user': 'dev-user', 'x-dev-password': 'dev-pass' });

      await run(req);

      expect(nextFunction).toHaveBeenCalledTimes(1);
      expect((req as unknown as { user: { role: string; isDev: boolean } }).user).toMatchObject({
        role: 'ADMIN',
        isDev: true,
      });
    });

    it('NÃO deve liberar com senha incorreta', async () => {
      process.env.NODE_ENV = 'development';
      process.env.USER_DEV = 'dev-user';
      process.env.PASSWORD_DEV = 'dev-pass';

      await run(buildRequest({ 'x-dev-user': 'dev-user', 'x-dev-password': 'errada' }));

      expect(nextFunction).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(401);
    });

    it('NÃO deve liberar em produção, mesmo com credenciais corretas', async () => {
      process.env.NODE_ENV = 'production';
      process.env.USER_DEV = 'dev-user';
      process.env.PASSWORD_DEV = 'dev-pass';

      await run(buildRequest({ 'x-dev-user': 'dev-user', 'x-dev-password': 'dev-pass' }));

      expect(nextFunction).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(401);
    });
  });

  describe('isDevBypassEnabled', () => {
    it('deve ficar desligado sem credenciais configuradas', () => {
      expect(isDevBypassEnabled()).toBe(false);
    });

    it('deve ficar desligado em produção', () => {
      process.env.NODE_ENV = 'production';
      process.env.USER_DEV = 'dev-user';
      process.env.PASSWORD_DEV = 'dev-pass';

      expect(isDevBypassEnabled()).toBe(false);
    });

    it('deve ficar ligado fora de produção com as duas credenciais configuradas', () => {
      process.env.NODE_ENV = 'development';
      process.env.USER_DEV = 'dev-user';
      process.env.PASSWORD_DEV = 'dev-pass';

      expect(isDevBypassEnabled()).toBe(true);
    });
  });

  describe('autenticação padrão (Firebase)', () => {
    it('deve responder 401 sem header Authorization', async () => {
      await run(buildRequest());

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve injetar o usuário decodificado e chamar next com token válido', async () => {
      mockVerifyIdToken.mockResolvedValue({ uid: 'u1', role: 'CLIENT' });
      const req = buildRequest({ authorization: 'Bearer token-valido' });

      await run(req);

      expect(mockVerifyIdToken).toHaveBeenCalledWith('token-valido');
      expect(nextFunction).toHaveBeenCalledTimes(1);
      expect((req as unknown as { user: unknown }).user).toEqual({ uid: 'u1', role: 'CLIENT' });
    });

    it('deve responder 401 com token inválido', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      mockVerifyIdToken.mockRejectedValue(new Error('token expirado'));

      await run(buildRequest({ authorization: 'Bearer token-ruim' }));

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(nextFunction).not.toHaveBeenCalled();
    });
  });
});
