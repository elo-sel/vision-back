import 'reflect-metadata';
import express from 'express';
import cors from 'cors';
import { initializeFirebase } from './config/firebase';
import { initializeCloudinary } from './config/cloudinary';
import routes from './routes';
import { isDevBypassEnabled } from './middleware/auth';
import 'dotenv/config';

// Inicialização das Infraestruturas
initializeFirebase();
initializeCloudinary();

const app = express();
app.use(express.json());
app.use(cors());

// Injeção de Rotas
app.use('/api', routes);

const PORT = process.env.PORT || 3001;

const server = app.listen(PORT, () => {
  console.log(`🚀 Solar Vision API rodando na porta ${PORT}`);
  if (isDevBypassEnabled()) {
    console.warn('⚠️ Bypass de desenvolvedor ATIVO (x-dev-user). Em produção, defina NODE_ENV=production.');
  }
});

// Captura erros de inicialização do servidor (ex: porta em uso)
server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`❌ Porta ${PORT} já está em uso. Encerre o processo que a ocupa e tente novamente.`);
  } else {
    console.error('❌ Erro fatal ao iniciar o servidor:', err);
  }
  process.exit(1);
});

// Captura exceções não tratadas para não matar o processo silenciosamente
process.on('uncaughtException', (err) => {
  console.error('❌ Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('❌ Unhandled Rejection:', reason);
});

export default app;
