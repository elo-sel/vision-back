import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { AIService } from '../ai-service';
import axios from 'axios';
import exifr from 'exifr';

// Mocks
jest.mock('axios');
jest.mock('exifr');
const uploadImageMock = jest.fn() as any;
jest.mock('../storage-service', () => ({
  StorageService: jest.fn().mockImplementation(() => ({
    uploadImage: uploadImageMock,
  })),
}));
const mockedAxios = axios as jest.Mocked<typeof axios>;
const mockedExifr = exifr as jest.Mocked<typeof exifr>;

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

describe('AIService - analyzeImage', () => {
  let aiService: AIService;

  beforeEach(() => {
    process.env.ROBOFLOW_API_KEY = 'test-key';
    delete process.env.CUSTOM_MODEL_ENDPOINT;
    delete process.env.CUSTOM_MODEL_API_KEY;
    aiService = new AIService();
    jest.clearAllMocks();

    mockInspectionRepo.findById.mockResolvedValue({
      id: 'insp-1',
      projectId: 'project-123',
      anomalies: mockAnomaliesSubCollection,
    });
    // Nenhuma anomalia pré-existente no projeto — numeração do código (PT-01, ...) começa do zero.
    mockInspectionRepo.whereEqualTo.mockReturnValue({ find: () => Promise.resolve([]) });
    uploadImageMock.mockResolvedValue({ firebaseUrl: '', cloudinaryUrl: 'https://cloudinary.com/image.jpg' });
    // Sem GPS por padrão — maioria das capturas reais de teste não tem EXIF.
    mockedExifr.gps.mockResolvedValue(undefined as any);
  });

  it('deve fazer upload das imagens ANTES de acionar a IA (imagens não se perdem se a IA falhar)', async () => {
    mockedAxios.post.mockResolvedValue({ data: { predictions: [], image: { width: 1000, height: 1000 } } });

    await aiService.analyzeImage('insp-1', Buffer.from('ir'), Buffer.from('rgb'));

    const lastUploadCallOrder = Math.max(...uploadImageMock.mock.invocationCallOrder);
    const aiCallOrder = mockedAxios.post.mock.invocationCallOrder[0];
    expect(uploadImageMock).toHaveBeenCalledTimes(2);
    expect(lastUploadCallOrder).toBeLessThan(aiCallOrder);
  });

  it('deve processar o par IR+RGB e salvar as anomalias detectadas como subcoleção da inspeção', async () => {
    const mockIrBuffer = Buffer.from('fake-ir-data');
    const mockRgbBuffer = Buffer.from('fake-rgb-data');

    // Simula resposta da API do Roboflow (Fase 0 — docs/ai_model_strategy.md)
    mockedAxios.post.mockResolvedValue({
      data: {
        predictions: [
          { x: 150, y: 150, width: 100, height: 100, confidence: 0.95, class: 'Medium-Hot-Spot' },
        ],
        image: { width: 1000, height: 1000 },
      },
    });

    mockAnomaliesSubCollection.create.mockResolvedValue({ id: 'anomaly-001' });

    const result = await aiService.analyzeImage('insp-1', mockIrBuffer, mockRgbBuffer);

    expect(mockedAxios.post).toHaveBeenCalledTimes(1); // IA roda só sobre o canal IR
    expect(mockAnomaliesSubCollection.create).toHaveBeenCalledWith(expect.objectContaining({
      code: 'PT-01',
      projectId: 'project-123',
      type: 'Ponto Quente',
      confidence: 0.95,
      severity: 'Médio', // Regra 4: classe "medium" -> ΔT proxy 20 -> Médio
      irUrl: expect.stringContaining('cloudinary.com'),
      rgbUrl: expect.stringContaining('cloudinary.com'),
      detectionSource: 'roboflow',
    }));
    expect(result).toHaveLength(1);
  });

  it('deve anexar as coordenadas GPS quando a imagem IR tiver EXIF com localização', async () => {
    mockedExifr.gps.mockResolvedValue({ latitude: -23.55, longitude: -46.63 });
    mockedAxios.post.mockResolvedValue({
      data: { predictions: [{ x: 10, y: 10, width: 10, height: 10, confidence: 0.9, class: 'High-Hot-Spot' }], image: { width: 1000, height: 1000 } },
    });

    await aiService.analyzeImage('insp-1', Buffer.from('ir'), Buffer.from('rgb'));

    expect(mockAnomaliesSubCollection.create).toHaveBeenCalledWith(expect.objectContaining({
      coordinates: { lat: -23.55, lng: -46.63 },
    }));
  });

  it('não deve quebrar a análise nem anexar coordinates quando a imagem não tiver GPS no EXIF', async () => {
    mockedAxios.post.mockResolvedValue({
      data: { predictions: [{ x: 10, y: 10, width: 10, height: 10, confidence: 0.9, class: 'High-Hot-Spot' }], image: { width: 1000, height: 1000 } },
    });

    await aiService.analyzeImage('insp-1', Buffer.from('ir'), Buffer.from('rgb'));

    const createdAnomaly = mockAnomaliesSubCollection.create.mock.calls[0][0] as { coordinates?: unknown };
    expect(createdAnomaly.coordinates).toBeUndefined();
  });

  it('deve continuar a numeração do código a partir das anomalias já existentes no projeto', async () => {
    const otherInspection = { id: 'insp-other', anomalies: { find: () => Promise.resolve([{ id: 'a1' }, { id: 'a2' }]) } };
    mockInspectionRepo.whereEqualTo.mockReturnValue({ find: () => Promise.resolve([otherInspection]) });
    mockedAxios.post.mockResolvedValue({
      data: {
        predictions: [{ x: 10, y: 10, width: 10, height: 10, confidence: 0.9, class: 'Low-Hot-Spot' }],
        image: { width: 1000, height: 1000 },
      },
    });

    await aiService.analyzeImage('insp-1', Buffer.from('ir'), Buffer.from('rgb'));

    expect(mockAnomaliesSubCollection.create).toHaveBeenCalledWith(expect.objectContaining({ code: 'PT-03' }));
  });

  it('deve atribuir severidade "Crítico" para classes estruturais graves (ex: Diode Failure)', async () => {
    mockedAxios.post.mockResolvedValue({
      data: {
        predictions: [
          { x: 30, y: 30, width: 40, height: 40, confidence: 0.98, class: 'Diode-Failure' },
        ],
        image: { width: 1000, height: 1000 },
      },
    });

    await aiService.analyzeImage('insp-1', Buffer.from('ir'), Buffer.from('rgb'));

    expect(mockAnomaliesSubCollection.create).toHaveBeenCalledWith(expect.objectContaining({
      type: 'Diodo Bypass Aberto',
      severity: 'Crítico',
    }));
  });

  it('deve lançar erro (sem mascarar com dado falso) se a API de IA falhar', async () => {
    mockedAxios.post.mockRejectedValue(new Error('AI Service Down'));

    await expect(aiService.analyzeImage('insp-1', Buffer.from('ir'), Buffer.from('rgb')))
      .rejects.toThrow('AI Service Down');
  });

  it('deve lançar erro se ROBOFLOW_API_KEY não estiver configurada', async () => {
    delete process.env.ROBOFLOW_API_KEY;

    await expect(aiService.analyzeImage('insp-1', Buffer.from('ir'), Buffer.from('rgb')))
      .rejects.toThrow('ROBOFLOW_API_KEY');
  });

  it('deve lançar erro se a inspeção não existir', async () => {
    mockInspectionRepo.findById.mockResolvedValue(null);

    await expect(aiService.analyzeImage('inexistente', Buffer.from('ir'), Buffer.from('rgb')))
      .rejects.toThrow('Inspeção não encontrada');
  });
});
