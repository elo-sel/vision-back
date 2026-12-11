// src/config/firebase.ts
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import * as fireorm from 'fireorm';
import 'dotenv/config';
import fs from 'fs';
import path from 'path';

export const initializeFirebase = () => {
  let serviceAccount: any = null;

  // 1. Tenta carregar da variável de ambiente
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    try {
      serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    } catch (_e) {
      console.warn('⚠️ FIREBASE_SERVICE_ACCOUNT no .env não é um JSON válido.');
    }
  }

  // 2. Se não encontrou, tenta o arquivo local
  if (!serviceAccount) {
    try {
      const filePath = path.resolve(process.cwd(), 'serviceAccountKey.json');
      if (fs.existsSync(filePath)) {
        serviceAccount = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        console.log('📂 Service Account carregada do arquivo local.');
      }
    } catch (_e) {
      console.error('❌ Erro ao ler serviceAccountKey.json local.');
    }
  }

  // 3. Inicialização Modular (Padrão v13)
  // Verificamos se já existem apps inicializados para evitar erro de duplicata
  if (getApps().length === 0) {
    if (serviceAccount) {
      initializeApp({
        // Aqui usamos o 'cert' importado diretamente de 'firebase-admin/app'
        credential: cert(serviceAccount),
        storageBucket: process.env.FIREBASE_STORAGE_BUCKET
      });
    } else {
      // Tenta inicialização padrão (ADC) caso não haja service account
      initializeApp();
      console.warn('⚠️ Firebase inicializado sem credenciais explícitas.');
    }
  }

  // 4. Configuração do FireORM
  const firestore = getFirestore();
  firestore.settings({ ignoreUndefinedProperties: true });
  fireorm.initialize(firestore);

  console.log('🔥 Firebase & FireORM: Conexão estabelecida com sucesso.');
  
  return { firestore };
};