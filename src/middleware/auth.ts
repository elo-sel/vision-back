import { Request, Response, NextFunction } from 'express';
import { getAuth } from 'firebase-admin/auth';
import dotenv from 'dotenv';
import { createHash, timingSafeEqual } from 'crypto';

dotenv.config();

/**
 * Compara duas strings em tempo constante (via hash, para igualar o tamanho dos buffers).
 */
const safeEqual = (a: string, b: string): boolean => {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
};

/**
 * O bypass de desenvolvedor só existe fora de produção e só com USER_DEV e
 * PASSWORD_DEV definidos (não vazios).
 * Sem essa guarda, `undefined === undefined` liberaria como ADMIN qualquer
 * requisição sem headers sempre que as variáveis não estivessem no ambiente.
 */
export const isDevBypassEnabled = (): boolean => {
  if (process.env.NODE_ENV === 'production') return false;
  return Boolean(process.env.USER_DEV) && Boolean(process.env.PASSWORD_DEV);
};

const isDevBypassRequest = (req: Request): boolean => {
  if (!isDevBypassEnabled()) return false;

  const devUser = req.headers['x-dev-user'];
  const devPass = req.headers['x-dev-password'];
  if (typeof devUser !== 'string' || typeof devPass !== 'string') return false;

  return safeEqual(devUser, process.env.USER_DEV as string)
    && safeEqual(devPass, process.env.PASSWORD_DEV as string);
};

export const authMiddleware = async (req: Request, res: Response, next: NextFunction) => {
  // 1. Bypass para Desenvolvedor (via Headers) — nunca em produção
  if (isDevBypassRequest(req)) {
    (req as any).user = {
      uid: 'dev-user-id',
      email: 'dev@solarvision.com.br',
      role: 'ADMIN', // Dev sempre entra como ADMIN
      isDev: true,
      name: 'Developer'
    };
    return next();
  }

  // 2. Autenticação Padrão Firebase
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
