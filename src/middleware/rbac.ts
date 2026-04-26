import { Request, Response, NextFunction } from 'express';

/**
 * Middleware para controle de acesso baseado em roles (RBAC)
 * @param allowedRoles Lista de papéis permitidos (ex: ['ADMIN', 'OPERATOR'])
 */
export const rbacMiddleware = (allowedRoles: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user;

    // Nota: Assume-se que a role foi injetada no token via Custom Claims do Firebase
    // Caso contrário, seria necessário buscar o documento do usuário no Firestore aqui.
    if (!user || !user.role || !allowedRoles.includes(user.role)) {
      return res.status(403).json({ 
        error: `Acesso negado para a função: ${user?.role || 'Desconhecida'}`, 
        code: 'auth/forbidden' 
      });
    }

    next();
  };
};
