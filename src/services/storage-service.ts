import { getStorage } from 'firebase-admin/storage';
import { v2 as cloudinary } from 'cloudinary';

export interface StorageResult {
  firebaseUrl: string;
  cloudinaryUrl: string;
}

export class StorageService {
  /**
   * Realiza o upload de uma imagem para o Firebase Storage e Cloudinary (Fallback).
   * @param buffer O buffer da imagem em memória.
   * @param destinationPath O caminho de destino no bucket (ex: 'projects/123/anomalies/PT-01.jpg').
   */
  async uploadImage(buffer: Buffer, destinationPath: string): Promise<StorageResult> {
    const result: StorageResult = {
      firebaseUrl: '',
      cloudinaryUrl: ''
    };

    // 1. Tentar Upload no Firebase Storage
    try {
      const bucket = getStorage().bucket();
      if (!bucket.name) {
        throw new Error('Firebase Storage Bucket não configurado');
      }
      const file = bucket.file(destinationPath);
      
      await file.save(buffer, {
        metadata: { contentType: 'image/jpeg' },
        public: true
      });

      // Nota: Em produção, idealmente usar getSignedUrl ou URL pública formatada
      result.firebaseUrl = `https://storage.googleapis.com/${bucket.name}/${destinationPath}`;
      console.log(`✅ Upload Firebase concluído: ${destinationPath}`);
    } catch (error) {
      console.error('❌ Erro no Firebase Storage, tentando fallback Cloudinary:', error);
    }

    // 2. Tentar Upload na Cloudinary (Sempre ou como Fallback)
    try {
      const cloudinaryResponse = await new Promise<any>((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          { folder: 'solar-vision', public_id: destinationPath.replace(/\//g, '_') },
          (error, result) => {
            if (error) reject(error);
            else resolve(result);
          }
        );
        uploadStream.end(buffer);
      });

      result.cloudinaryUrl = cloudinaryResponse.secure_url;
      console.log(`✅ Upload Cloudinary concluído: ${result.cloudinaryUrl}`);
    } catch (error) {
      console.error('❌ Erro crítico no Cloudinary:', error);
    }

    return result;
  }
}
