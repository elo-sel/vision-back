import { Request, Response, NextFunction } from 'express';

/**
 * Middleware para controle de acesso refinado baseado em plantAccess
 * Restringe CLIENTS a acessarem apenas projetos autorizados.
 */
export const accessControlMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const user = (req as any).user;

  // 1. Se não houver usuário (não deveria acontecer se o authMiddleware vier antes), bloqueia.
  if (!user) {
    return res.status(403).json({ 
      error: 'Usuário não identificado', 
      code: 'auth/forbidden' 
    });
  }

  // 2. Se for ADMIN, OPERATOR ou o usuário Dev do bypass, tem acesso total.
  if (user.role === 'ADMIN' || user.role === 'OPERATOR' || user.isDev) {
    return next();
  }

  // 3. Se for CLIENT, validar plantAccess
  if (user.role === 'CLIENT') {
    const projectId = req.params.id || req.params.projectId;

    if (!projectId) {
      // Se a rota não tem ID de projeto (ex: listagem), o filtro deve ser feito no Repositório.
      return next();
    }

    const hasAccess = user.plantAccess && Array.isArray(user.plantAccess) 
      ? user.plantAccess.includes(projectId)
      : false;

    if (!hasAccess) {
      return res.status(403).json({
        error: 'Você não tem permissão para acessar esta usina/projeto',
        code: 'auth/forbidden'
      });
    }

    return next();
  }

  // 4. Role desconhecida ou não tratada
  return res.status(403).json({ 
    error: 'Papel de usuário inválido para esta operação', 
    code: 'auth/forbidden' 
  });
};
