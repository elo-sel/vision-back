import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { Request, Response, NextFunction } from 'express';
import { accessControlMiddleware } from '../access';

describe('accessControlMiddleware', () => {
  let mockRequest: any;
  let mockResponse: any;
  let nextFunction: NextFunction = jest.fn();

  beforeEach(() => {
    mockRequest = {
      params: {},
      user: undefined,
    };
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    nextFunction = jest.fn();
    jest.clearAllMocks();
  });

  it('deve permitir acesso (next) se o usuário for ADMIN', () => {
    mockRequest.user = { role: 'ADMIN', plantAccess: [] };
    mockRequest.params = { id: 'any-project' };

    accessControlMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(nextFunction).toHaveBeenCalled();
  });

  it('deve permitir acesso (next) se o usuário for OPERATOR', () => {
    mockRequest.user = { role: 'OPERATOR', plantAccess: [] };
    mockRequest.params = { id: 'any-project' };

    accessControlMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(nextFunction).toHaveBeenCalled();
  });

  it('deve permitir acesso (next) se o usuário for CLIENT e o projectId estiver no plantAccess', () => {
    const projectId = 'project-123';
    mockRequest.user = { role: 'CLIENT', plantAccess: [projectId] };
    mockRequest.params = { id: projectId };

    accessControlMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(nextFunction).toHaveBeenCalled();
  });

  it('deve permitir acesso (next) se o parâmetro for projectId (ao invés de id) e estiver no plantAccess', () => {
    const projectId = 'project-123';
    mockRequest.user = { role: 'CLIENT', plantAccess: [projectId] };
    mockRequest.params = { projectId: projectId };

    accessControlMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(nextFunction).toHaveBeenCalled();
  });

  it('deve bloquear (403) se o usuário for CLIENT e o projectId NÃO estiver no plantAccess', () => {
    mockRequest.user = { role: 'CLIENT', plantAccess: ['other-project'] };
    mockRequest.params = { id: 'secret-project' };

    accessControlMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(mockResponse.status).toHaveBeenCalledWith(403);
    expect(mockResponse.json).toHaveBeenCalledWith(expect.objectContaining({
      code: 'auth/forbidden'
    }));
    expect(nextFunction).not.toHaveBeenCalled();
  });

  it('deve bloquear (403) se o usuário não estiver autenticado (req.user ausente)', () => {
    mockRequest.user = undefined;
    
    accessControlMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(mockResponse.status).toHaveBeenCalledWith(403);
    expect(nextFunction).not.toHaveBeenCalled();
  });
});
