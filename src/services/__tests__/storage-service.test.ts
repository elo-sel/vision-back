import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { StorageService } from '../storage-service';
import { getStorage } from 'firebase-admin/storage';
import { v2 as cloudinary } from 'cloudinary';

// Mock do Firebase Admin Modular
jest.mock('firebase-admin/storage', () => ({
  getStorage: jest.fn(),
}));

const mockFile = {
  save: jest.fn(),
  getSignedUrl: jest.fn(() => Promise.resolve(['https://firebase-url.com'])),
};

const mockBucket = {
  file: jest.fn((_path: string) => mockFile),
  name: 'test-bucket',
};

jest.mock('cloudinary', () => ({
  v2: {
    uploader: {
      upload_stream: jest.fn(),
    },
  },
}));

describe('StorageService', () => {
  let storageService: StorageService;

  beforeEach(() => {
    storageService = new StorageService();
    jest.clearAllMocks();

    (getStorage as jest.Mock).mockReturnValue({
      bucket: jest.fn().mockReturnValue(mockBucket),
    });

    (cloudinary.uploader.upload_stream as jest.Mock).mockImplementation((_options: any, callback: any) => {
      const mockStream = {
        end: jest.fn(() => {
          callback(null, { secure_url: 'https://cloudinary-url.com' });
        }),
      };
      return mockStream;
    });
  });

  describe('uploadImage', () => {
    it('deve realizar upload em ambos os serviços com sucesso', async () => {
      const buffer = Buffer.from('test');
      const result = await storageService.uploadImage(buffer, 'test/path.jpg');

      expect(result.firebaseUrl).toBeDefined();
      expect(result.cloudinaryUrl).toBeDefined();
    });

    it('deve usar Cloudinary como fallback se Firebase falhar', async () => {
      const mockBuffer = Buffer.from('test');
      (mockFile.save as jest.Mock<any>).mockRejectedValue(new Error('Firebase Error'));

      const result = await storageService.uploadImage(mockBuffer, 'test.jpg');

      // Mesmo com erro no Firebase, deve retornar a URL da Cloudinary
      expect(result.cloudinaryUrl).toBe('https://cloudinary-url.com');
      expect(result.firebaseUrl).toBe(''); // Ou nulo/marcado como erro
    });
  });
});
