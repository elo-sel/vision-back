import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { AIService } from '../ai-service';
import { getAnomalyRepository } from '../../repositories';
import axios from 'axios';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

jest.mock('../../repositories', () => ({
  getAnomalyRepository: jest.fn(() => ({
    create: jest.fn((data: any) => Promise.resolve({ id: 'anomaly-123', ...data })),
  })),
}));

// Mock para a biblioteca canvas (geralmente difícil de testar sem mocks pesados)
jest.mock('canvas', () => ({
  createCanvas: jest.fn(() => ({
    getContext: jest.fn(() => ({
      drawImage: jest.fn(),
      strokeRect: jest.fn(),
      fillText: jest.fn(),
      strokeStyle: '',
      lineWidth: 0,
      font: '',
      fillStyle: '',
    })),
    toBuffer: jest.fn(() => Buffer.from('processed-image')),
  })),
  loadImage: jest.fn(() => Promise.resolve({ width: 1000, height: 1000 })),
}));

describe('AIService', () => {
  let aiService: AIService;

  beforeEach(() => {
    process.env.HUGGINGFACE_TOKEN = 'test-token';
    aiService = new AIService();
    jest.clearAllMocks();
  });

  describe('invokeInference', () => {
    it('deve chamar a API do Hugging Face e processar a imagem', async () => {
      const mockHuggingFaceResponse = {
        data: [
          { label: 'Hotspot', score: 0.95, box: { xmin: 10, ymin: 10, xmax: 50, ymax: 50 } }
        ]
      };
      mockedAxios.post.mockResolvedValue(mockHuggingFaceResponse);

      const mockBuffer = Buffer.from('fake-image');
      const result = await aiService.invokeInference('project-123', 'unit-456', mockBuffer);

      expect(mockedAxios.post).toHaveBeenCalled();
      expect(result).toHaveLength(1);
      expect(result[0].type).toBe('Hotspot');
      expect(result[0].boundingBox.x).toBeLessThanOrEqual(1); // Deve estar normalizado
    });

    it('deve lidar com falhas na API de IA', async () => {
      mockedAxios.post.mockRejectedValue(new Error('Hugging Face Down'));

      const mockBuffer = Buffer.from('fake-image');
      await expect(aiService.invokeInference('project-123', 'unit-456', mockBuffer))
        .rejects.toThrow('Hugging Face Down');
    });
  });
});
