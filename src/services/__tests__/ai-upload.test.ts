import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { AIService } from '../ai-service';
import { StorageService } from '../storage-service';

import axios from 'axios';

// Mocks
jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

const uploadImageMock = jest.fn() as any;

jest.mock('../storage-service', () => {
  return {
    StorageService: jest.fn().mockImplementation(() => ({
      uploadImage: uploadImageMock
    }))
  };
});

const mockAnomaliesSubCollection = {
  create: jest.fn() as any,
};

const mockInspectionRepo = {
  findById: jest.fn() as any,
  whereEqualTo: jest.fn() as any,
};

jest.mock('../../repositories', () => ({
  getInspectionRepository: () => mockInspectionRepo,
}));

describe('AIService - Fluxo com Cloudinary', () => {
  let aiService: AIService;

  beforeEach(() => {
    process.env.ROBOFLOW_API_KEY = 'test-key';
    delete process.env.CUSTOM_MODEL_ENDPOINT;
    delete process.env.CUSTOM_MODEL_API_KEY;
    aiService = new AIService();
    const _storageService = new StorageService() as jest.Mocked<StorageService>;
    jest.clearAllMocks();

    mockInspectionRepo.findById.mockResolvedValue({
      id: 'insp-789',
      projectId: 'proj-789',
      anomalies: mockAnomaliesSubCollection,
    });
    mockInspectionRepo.whereEqualTo.mockReturnValue({ find: () => Promise.resolve([]) });
  });

  it('deve realizar upload das imagens IR e RGB apenas para o Cloudinary', async () => {
    const mockIrBuffer = Buffer.from('ir-image');
    const mockRgbBuffer = Buffer.from('rgb-image');

    // Mock do StorageService para retornar apenas Cloudinary
    uploadImageMock.mockResolvedValue({
      firebaseUrl: '',
      cloudinaryUrl: 'https://cloudinary.com/image-original.jpg'
    });

    // Mock da API de IA (Roboflow — Fase 0, docs/ai_model_strategy.md)
    mockedAxios.post.mockResolvedValue({
      data: {
        predictions: [{ x: 200, y: 200, width: 200, height: 200, confidence: 0.95, class: 'High-Hot-Spot' }],
        image: { width: 1000, height: 1000 },
      }
    });

    const _result = await aiService.analyzeImage('insp-789', mockIrBuffer, mockRgbBuffer);

    // Verificações
    expect(mockAnomaliesSubCollection.create).toHaveBeenCalledWith(expect.objectContaining({
      irUrl: expect.stringContaining('cloudinary.com'),
      rgbUrl: expect.stringContaining('cloudinary.com')
    }));
  });
});
