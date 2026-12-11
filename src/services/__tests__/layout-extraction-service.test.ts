import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const generateContentMock = jest.fn() as jest.Mock<any>;

jest.mock('@google/genai', () => ({
  GoogleGenAI: jest.fn().mockImplementation(() => ({
    models: { generateContent: generateContentMock },
  })),
  createUserContent: (parts: unknown[]) => parts,
  createPartFromBase64: (data: string, mimeType: string) => ({ data, mimeType }),
  Type: { OBJECT: 'OBJECT', STRING: 'STRING' },
}));

jest.mock('../../utils/pdfToImage', () => ({
  renderFirstPageToPng: jest.fn(async () => Buffer.from('imagem-fake')),
}));

import { LayoutExtractionService } from '../layout-extraction-service';

describe('LayoutExtractionService', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('isConfigured', () => {
    it('retorna false sem GEMINI_API_KEY', () => {
      delete process.env.GEMINI_API_KEY;
      expect(new LayoutExtractionService().isConfigured()).toBe(false);
    });

    it('retorna true com GEMINI_API_KEY definida', () => {
      process.env.GEMINI_API_KEY = 'test-key';
      expect(new LayoutExtractionService().isConfigured()).toBe(true);
    });
  });

  describe('extract', () => {
    it('lança erro claro quando GEMINI_API_KEY não está configurada', async () => {
      delete process.env.GEMINI_API_KEY;
      const service = new LayoutExtractionService();

      await expect(service.extract(Buffer.from('pdf'))).rejects.toThrow('GEMINI_API_KEY não configurada');
    });

    it('retorna os campos extraídos quando a IA responde com JSON válido', async () => {
      process.env.GEMINI_API_KEY = 'test-key';
      generateContentMock.mockResolvedValue({
        text: JSON.stringify({
          name: 'UFV Rio Minas XIV (B)',
          capacity: '1.32',
          moduleCount: '2016',
          stringCount: '72',
          inverterModel: null,
        }),
      });

      const result = await new LayoutExtractionService().extract(Buffer.from('pdf'));

      expect(result).toEqual({
        name: 'UFV Rio Minas XIV (B)',
        capacity: '1.32',
        moduleCount: '2016',
        stringCount: '72',
        inverterModel: undefined,
      });
    });

    it('lança erro quando a IA não retorna texto algum', async () => {
      process.env.GEMINI_API_KEY = 'test-key';
      generateContentMock.mockResolvedValue({ text: undefined });

      await expect(new LayoutExtractionService().extract(Buffer.from('pdf')))
        .rejects.toThrow('não retornou dados extraídos');
    });

    it('propaga o erro se a chamada à API do Gemini falhar (erro não passível de retry)', async () => {
      process.env.GEMINI_API_KEY = 'test-key';
      generateContentMock.mockRejectedValue(new Error('quota excedida'));

      await expect(new LayoutExtractionService().extract(Buffer.from('pdf')))
        .rejects.toThrow('quota excedida');
      expect(generateContentMock).toHaveBeenCalledTimes(1); // sem status 503/429 -> não insiste
    });

    describe('retry em erro 503 (alta demanda — comum em chamadas multimodais reais)', () => {
      const makeApiError = (status: number) => {
        const error = new Error(`{"error":{"code":${status},"status":"UNAVAILABLE"}}`);
        (error as Error & { status: number }).status = status;
        return error;
      };

      beforeEach(() => {
        process.env.GEMINI_API_KEY = 'test-key';
        jest.useFakeTimers();
      });

      afterEach(() => {
        jest.useRealTimers();
      });

      it('tenta de novo em 503 e retorna o resultado se uma tentativa seguinte funcionar', async () => {
        generateContentMock
          .mockRejectedValueOnce(makeApiError(503))
          .mockResolvedValueOnce({ text: JSON.stringify({ name: 'UFV Teste' }) });

        const promise = new LayoutExtractionService().extract(Buffer.from('pdf'));
        await jest.advanceTimersByTimeAsync(10_000);

        await expect(promise).resolves.toEqual(expect.objectContaining({ name: 'UFV Teste' }));
        expect(generateContentMock).toHaveBeenCalledTimes(2);
      });

      it('desiste após esgotar as tentativas se o 503 persistir', async () => {
        generateContentMock.mockRejectedValue(makeApiError(503));

        const promise = new LayoutExtractionService().extract(Buffer.from('pdf'));
        promise.catch(() => {}); // evita unhandled rejection antes do await abaixo
        await jest.advanceTimersByTimeAsync(30_000);

        await expect(promise).rejects.toThrow();
        expect(generateContentMock).toHaveBeenCalledTimes(3); // MAX_ATTEMPTS
      });
    });

    describe('erro 429 (cota esgotada) — não insiste, mensagem amigável direto', () => {
      beforeEach(() => {
        process.env.GEMINI_API_KEY = 'test-key';
      });

      it('não tenta de novo em 429 (retry não resolveria uma cota diária esgotada)', async () => {
        const error = new Error('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}');
        (error as Error & { status: number }).status = 429;
        generateContentMock.mockRejectedValue(error);

        await expect(new LayoutExtractionService().extract(Buffer.from('pdf'))).rejects.toThrow();
        expect(generateContentMock).toHaveBeenCalledTimes(1);
      });

      it('dá uma mensagem específica quando é cota DIÁRIA esgotada (visto em teste real)', async () => {
        const error = new Error(
          '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests... GenerateRequestsPerDayPerProjectPerModel-FreeTier"}}'
        );
        (error as Error & { status: number }).status = 429;
        generateContentMock.mockRejectedValue(error);

        await expect(new LayoutExtractionService().extract(Buffer.from('pdf')))
          .rejects.toThrow(/cota diária/i);
      });
    });
  });
});
