import 'reflect-metadata';
import express from 'express';
import { initializeFirebase } from './config/firebase';
import { initializeCloudinary } from './config/cloudinary';
import routes from './routes';
import 'dotenv/config';

// Inicialização das Infraestruturas
initializeFirebase();
initializeCloudinary();

const app = express();
app.use(express.json());

// Injeção de Rotas
app.use('/api', routes);

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`🚀 Solar Vision API rodando na porta ${PORT}`);
});

export default app;
