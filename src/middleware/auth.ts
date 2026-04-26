import { Request, Response, NextFunction } from 'express';
import { getAuth } from 'firebase-admin/auth';

export const authMiddleware = async (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token não fornecido ou inválido', code: 'auth/unauthorized' });
  }

  const token = authHeader.split('Bearer ')[1];

  try {
    const decodedToken = await getAuth().verifyIdToken(token);
    (req as any).user = decodedToken; // Injeta o usuário decodificado na request
    next();
  } catch (error) {
    console.error('❌ Erro na validação do token:', error);
    return res.status(401).json({ error: 'Token inválido ou expirado', code: 'auth/invalid-token' });
  }
};
