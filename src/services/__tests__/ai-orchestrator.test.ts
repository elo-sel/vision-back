import { describe, it, expect } from '@jest/globals';
import { AIOrchestrator } from '../ai-orchestrator';
import { AIDetectionResult, AIProvider } from '../../types/ai';

const box = (xMin: number, yMin: number, xMax: number, yMax: number) => ({ xMin, yMin, xMax, yMax });

const makeProvider = (name: AIProvider['name'], configured: boolean, results: AIDetectionResult[] | Error): AIProvider => ({
  name,
  isConfigured: () => configured,
  detect: async () => {
    if (results instanceof Error) throw results;
    return results;
  },
});

describe('AIOrchestrator', () => {
  it('roda só o Roboflow quando o modelo próprio não está configurado', async () => {
    const roboflow = makeProvider('roboflow', true, [
      { type: 'Ponto Quente', confidence: 0.5, boundingBox: box(0, 0, 0.1, 0.1) },
    ]);
    const customModel = makeProvider('custom-model', false, []);
    const orchestrator = new AIOrchestrator(roboflow, customModel);

    const result = await orchestrator.detect(Buffer.from('img'));

    expect(result).toHaveLength(1);
    expect(result[0].source).toBe('roboflow');
  });

  it('mantém as duas detecções separadas quando não há sobreposição espacial', async () => {
    const roboflow = makeProvider('roboflow', true, [
      { type: 'Ponto Quente', confidence: 0.5, boundingBox: box(0, 0, 0.1, 0.1) },
    ]);
    const customModel = makeProvider('custom-model', true, [
      { type: 'Sujeira', confidence: 0.7, boundingBox: box(0.5, 0.5, 0.6, 0.6) },
    ]);
    const orchestrator = new AIOrchestrator(roboflow, customModel);

    const result = await orchestrator.detect(Buffer.from('img'));

    expect(result).toHaveLength(2);
    expect(result.map(r => r.source).sort()).toEqual(['custom-model', 'roboflow']);
  });

  it('reconcilia como "ambos" quando as bounding boxes se sobrepõem o suficiente (mesma região)', async () => {
    const roboflow = makeProvider('roboflow', true, [
      { type: 'Ponto Quente', confidence: 0.5, boundingBox: box(0.1, 0.1, 0.3, 0.3) },
    ]);
    const customModel = makeProvider('custom-model', true, [
      { type: 'Múltiplos Pontos Quentes', confidence: 0.9, boundingBox: box(0.12, 0.12, 0.32, 0.32) },
    ]);
    const orchestrator = new AIOrchestrator(roboflow, customModel);

    const result = await orchestrator.detect(Buffer.from('img'));

    expect(result).toHaveLength(1);
    expect(result[0].source).toBe('ambos');
    // Em caso de concordância, prevalece a classificação do modelo próprio
    expect(result[0].type).toBe('Múltiplos Pontos Quentes');
  });

  it('não descarta o Roboflow se o modelo próprio falhar', async () => {
    const roboflow = makeProvider('roboflow', true, [
      { type: 'Ponto Quente', confidence: 0.5, boundingBox: box(0, 0, 0.1, 0.1) },
    ]);
    const customModel = makeProvider('custom-model', true, new Error('modelo próprio fora do ar'));
    const orchestrator = new AIOrchestrator(roboflow, customModel);

    const result = await orchestrator.detect(Buffer.from('img'));

    expect(result).toHaveLength(1);
    expect(result[0].source).toBe('roboflow');
  });

  it('propaga o erro se o próprio Roboflow falhar', async () => {
    const roboflow = makeProvider('roboflow', true, new Error('Roboflow fora do ar'));
    const customModel = makeProvider('custom-model', false, []);
    const orchestrator = new AIOrchestrator(roboflow, customModel);

    await expect(orchestrator.detect(Buffer.from('img'))).rejects.toThrow('Roboflow fora do ar');
  });
});
