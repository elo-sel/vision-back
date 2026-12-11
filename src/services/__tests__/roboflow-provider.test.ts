import { jest, describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import axios from 'axios';
import { RoboflowProvider, translateClass, getActiveModelConfig } from '../roboflow-provider';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('RoboflowProvider — seleção de modelo (ROBOFLOW_MODEL)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.ROBOFLOW_API_KEY = 'test-key';
    delete process.env.ROBOFLOW_MODEL;
    delete process.env.ROBOFLOW_MODEL_ENDPOINT;
    jest.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('usa "thermal-anomalies" como modelo padrão quando ROBOFLOW_MODEL não está definido', () => {
    expect(getActiveModelConfig().endpoint).toBe('https://detect.roboflow.com/thermal-anomalies-jev7w/2');
  });

  it('troca de modelo (endpoint + class mapping) via ROBOFLOW_MODEL', () => {
    process.env.ROBOFLOW_MODEL = 'solar-combined';
    expect(getActiveModelConfig().endpoint).toBe('https://detect.roboflow.com/solar-combined/1');
    expect(translateClass('Hotspot').type).toBe('Ponto Quente');
  });

  it('ignora um valor desconhecido de ROBOFLOW_MODEL e cai para o padrão', () => {
    process.env.ROBOFLOW_MODEL = 'modelo-que-nao-existe';
    expect(getActiveModelConfig().endpoint).toBe('https://detect.roboflow.com/thermal-anomalies-jev7w/2');
  });

  it('mapeia as classes do modelo "solar-panel" (Marius Lee), incluindo birdpoop -> Sujeira', () => {
    process.env.ROBOFLOW_MODEL = 'solar-panel';
    const { classMapping } = getActiveModelConfig();
    expect(translateClass('birdpoop', classMapping).type).toBe('Sujeira');
    expect(translateClass('Defects', classMapping).type).toBe('Múltiplos Pontos Quentes');
    expect(translateClass('Defect', classMapping).type).toBe('Ponto Quente');
  });

  it('chama a API do modelo selecionado (não o padrão) quando ROBOFLOW_MODEL aponta pra outro', async () => {
    process.env.ROBOFLOW_MODEL = 'solar-combined';
    mockedAxios.post.mockResolvedValue({
      data: { predictions: [{ x: 50, y: 50, width: 20, height: 20, confidence: 0.8, class: 'Hotspot' }], image: { width: 100, height: 100 } },
    });

    const provider = new RoboflowProvider();
    const results = await provider.detect(Buffer.from('img'));

    expect(mockedAxios.post).toHaveBeenCalledWith(
      'https://detect.roboflow.com/solar-combined/1',
      expect.any(String),
      expect.any(Object)
    );
    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('Ponto Quente');
  });

  it('ROBOFLOW_MODEL_ENDPOINT sobrescreve só o endpoint, mantendo o class mapping do modelo selecionado', async () => {
    process.env.ROBOFLOW_MODEL_ENDPOINT = 'https://detect.roboflow.com/endpoint-customizado/9';
    mockedAxios.post.mockResolvedValue({
      data: { predictions: [{ x: 10, y: 10, width: 10, height: 10, confidence: 0.9, class: 'Diode-Failure' }], image: { width: 100, height: 100 } },
    });

    const provider = new RoboflowProvider();
    const results = await provider.detect(Buffer.from('img'));

    expect(mockedAxios.post).toHaveBeenCalledWith(
      'https://detect.roboflow.com/endpoint-customizado/9',
      expect.any(String),
      expect.any(Object)
    );
    expect(results[0].type).toBe('Diodo Bypass Aberto');
  });
});
