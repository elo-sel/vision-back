import { v2 as cloudinary } from 'cloudinary';

export interface StorageResult {
  firebaseUrl: string; // Mantido para compatibilidade de tipo, mas vazio por enquanto
  cloudinaryUrl: string;
}

export class StorageService {
  /**
   * Realiza o upload de uma imagem exclusivamente para o Cloudinary (MVP).
   * @param buffer O buffer da imagem em memória.
   * @param destinationPath O caminho de destino/nome do arquivo.
   */
  async uploadImage(buffer: Buffer, destinationPath: string): Promise<StorageResult> {
    const result: StorageResult = {
      firebaseUrl: '',
      cloudinaryUrl: ''
    };

    try {
      const cloudinaryResponse = await new Promise<any>((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          { 
            folder: 'solar-vision', 
            public_id: destinationPath.replace(/\//g, '_').replace(/\.[^/.]+$/, "") 
          },
          (error, result) => {
            if (error) reject(error);
            else resolve(result);
          }
        );
        uploadStream.end(buffer);
      });

      result.cloudinaryUrl = cloudinaryResponse.secure_url;
    } catch (error) {
      console.error('❌ Erro crítico no Cloudinary:', error);
      throw error;
    }

    return result;
  }

  /**
   * Upload de arquivos não-imagem (ex: PDF de layout) — `resource_type: 'raw'`
   * guarda o arquivo original como está, sem tentar rasterizar/transformar
   * como o Cloudinary faz por padrão para uploads do tipo `image`.
   */
  async uploadRawFile(buffer: Buffer, destinationPath: string): Promise<StorageResult> {
    const result: StorageResult = {
      firebaseUrl: '',
      cloudinaryUrl: ''
    };

    try {
      const cloudinaryResponse = await new Promise<any>((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          {
            folder: 'solar-vision',
            resource_type: 'raw',
            public_id: destinationPath.replace(/\//g, '_')
          },
          (error, result) => {
            if (error) reject(error);
            else resolve(result);
          }
        );
        uploadStream.end(buffer);
      });

      result.cloudinaryUrl = cloudinaryResponse.secure_url;
    } catch (error) {
      console.error('❌ Erro crítico no Cloudinary (raw):', error);
      throw error;
    }

    return result;
  }
}
