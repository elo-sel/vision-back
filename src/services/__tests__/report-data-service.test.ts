import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { ReportDataService } from '../report-data-service';
import { getProjectRepository, getInspectionRepository, getAnomalyRepository } from '../../repositories';

// Mock dos repositórios
const mockProjectRepo = { findById: jest.fn() };
const mockInspectionRepo = { findById: jest.fn() };
const mockAnomalyRepo = { find: jest.fn() };

jest.mock('../../repositories', () => ({
  getProjectRepository: () => mockProjectRepo,
  getInspectionRepository: () => mockInspectionRepo,
  getAnomalyRepository: () => mockAnomalyRepo,
}));

describe('ReportDataService', () => {
  let reportDataService: ReportDataService;

  beforeEach(() => {
    reportDataService = new ReportDataService();
    jest.clearAllMocks();
  });

  describe('getReportPackage', () => {
    it('deve consolidar dados do projeto, inspeção e anomalias filtradas', async () => {
      // 1. Setup de dados mockados
      const mockProject = { id: 'proj-123', name: 'Usina Solar X', assetType: 'UFV' };
      const mockInspection = { id: 'insp-456', inspector: 'João Silva', status: 'Concluída' };
      
      const mockAnomalies = [
        { id: 'anom-1', projectId: 'proj-123', type: 'Ponto Quente', status: 'Em Análise', severity: 'Crítico' },
        { id: 'anom-2', projectId: 'proj-123', type: 'Sujeira', status: 'Resolvido', severity: 'Baixo' },
        { id: 'anom-3', projectId: 'proj-123', type: 'Falso Positivo', status: 'Falso Positivo', severity: 'Baixo' }, // Deve ser filtrado
        { id: 'anom-4', projectId: 'proj-123', type: 'Novo Ponto', status: 'Pendente', severity: 'Médio' }, // Deve ser filtrado
      ];

      (mockProjectRepo.findById as jest.Mock<any>).mockResolvedValue(mockProject);
      (mockAnomalyRepo.find as jest.Mock<any>).mockResolvedValue(mockAnomalies);

      // 2. Execução
      const result = await reportDataService.getReportPackage('proj-123');

      // 3. Verificações
      expect(result.project.name).toBe('Usina Solar X');
      
      // Validação da Regra 10: Apenas anomalias analisadas e não falso-positivos
      expect(result.anomalies).toHaveLength(2);
      expect(result.anomalies.map((a: any) => a.id)).toContain('anom-1');
      expect(result.anomalies.map((a: any) => a.id)).toContain('anom-2');
      expect(result.anomalies.map((a: any) => a.id)).not.toContain('anom-3');
      expect(result.anomalies.map((a: any) => a.id)).not.toContain('anom-4');
    });

    it('deve calcular corretamente o sumário executivo (estatísticas)', async () => {
      const mockAnomalies = [
        { id: '1', projectId: 'p1', status: 'Em Análise', severity: 'Crítico' },
        { id: '2', projectId: 'p1', status: 'Em Análise', severity: 'Crítico' },
        { id: '3', projectId: 'p1', status: 'Resolvido', severity: 'Médio' },
        { id: '4', projectId: 'p1', status: 'Resolvido', severity: 'Baixo' },
      ];

      (mockProjectRepo.findById as jest.Mock<any>).mockResolvedValue({ id: 'p1' });
      (mockAnomalyRepo.find as jest.Mock<any>).mockResolvedValue(mockAnomalies);

      const result = await reportDataService.getReportPackage('p1');

      expect(result.summary.counts.critical).toBe(2);
      expect(result.summary.counts.medium).toBe(1);
      expect(result.summary.counts.low).toBe(1);
      expect(result.summary.totalAnomalies).toBe(4);
    });

    it('deve lançar erro se o projeto não for encontrado', async () => {
      (mockProjectRepo.findById as jest.Mock<any>).mockResolvedValue(null);

      await expect(reportDataService.getReportPackage('invalid-id'))
        .rejects.toThrow('Projeto não encontrado');
    });
  });
});
