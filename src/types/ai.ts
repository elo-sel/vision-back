/**
 * Contrato de saída normalizado entre provedores de IA (Fase 0: Roboflow;
 * Fase 2: modelo próprio, treinado com validações técnicas), conforme
 * docs/ai_model_strategy.md — seção 5.
 *
 * Cada adaptador de provedor (ex: roboflow-provider.ts) deve converter o
 * formato nativo do provedor para este contrato único antes de o
 * ai-service.ts persistir a anomalia no Firestore.
 */
export interface AIDetectionResult {
  type: string; // Já traduzido para a taxonomia interna (Regra 4/8 do AGENTS.md)
  confidence: number; // 0 a 1
  boundingBox: {
    xMin: number; // Normalizado 0 a 1 (Regra 6 do AGENTS.md)
    yMin: number;
    xMax: number;
    yMax: number;
  };
  deltaT?: number; // Só disponível quando o provedor expõe temperatura real (ex: parsing radiométrico próprio); ausente na Fase 0 (Roboflow)
  affectedArea?: number; // Percentual (0 a 100) da área do módulo afetada — usado para Sombreamento (Regra 8)
  source?: DetectionSource; // Preenchido pelo AIOrchestrator — qual(is) provedor(es) geraram esta detecção
}

/**
 * 'roboflow' | 'custom-model' — detecção veio de só um provedor.
 * 'ambos' — os dois provedores detectaram a mesma região (alta confiança).
 */
export type DetectionSource = 'roboflow' | 'custom-model' | 'ambos';

/**
 * Contrato que todo adaptador de provedor de IA deve implementar —
 * permite ao AIOrchestrator (ai-orchestrator.ts) rodar múltiplos provedores
 * de forma intercambiável, sem o ai-service.ts saber qual está por trás.
 */
export interface AIProvider {
  readonly name: DetectionSource;
  /** Indica se as credenciais/endpoint deste provedor estão configurados. */
  isConfigured(): boolean;
  detect(imageBuffer: Buffer): Promise<AIDetectionResult[]>;
}
