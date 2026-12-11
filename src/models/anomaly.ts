export class AnomalyLocation {
  route: string;
  string: string;
  position: 'superior' | 'inferior';
}

export class GeoCoordinates {
  lat: number;
  lng: number;
}

export class BoundingBox {
  x: number; // Normalizado 0 a 1
  y: number; // Normalizado 0 a 1
  width: number; // Normalizado 0 a 1
  height: number; // Normalizado 0 a 1
}

export class AnomalyTimestamps {
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Subcoleção de `inspections` (ver Inspection.anomalies) — sem @Collection
 * própria porque não vive mais na raiz do Firestore.
 * `projectId` e `inspectionId` ficam denormalizados aqui de propósito: o
 * primeiro permite listar todas as anomalias de um projeto sem iterar cada
 * inspeção, o segundo permite ao front-end montar a rota de validação
 * (PATCH /inspections/:inspectionId/anomalies/:anomalyId/status) sem
 * precisar saber a hierarquia do Firestore.
 */
export class Anomaly {
  id: string;
  code: string; // Identificador curto e sequencial por projeto (ex: PT-01) — só para exibição
  projectId: string;
  inspectionId: string;
  type: string;
  confidence: number; // 0 a 1 — certeza da IA na detecção (Regra 12 do AGENTS.md do front)
  deltaT: number;
  severity: 'Crítico' | 'Médio' | 'Baixo';
  status: 'Pendente' | 'Em Análise' | 'Falso Positivo' | 'Resolvido';
  
  location?: AnomalyLocation; // Mapeamento manual do ativo (Regra 9) — não preenchido pela IA
  coordinates?: GeoCoordinates; // GPS extraído do EXIF da imagem IR (utils/exif.ts) — ausente quando a captura não tem esse dado

  irUrl: string; // Firebase Storage URL
  irCloudinaryUrl?: string; // Fallback
  
  rgbUrl: string; // Digital Twin URL
  rgbCloudinaryUrl?: string; // Fallback
  
  boundingBox: BoundingBox;
  affectedArea?: number;

  // Origem da detecção (ver ai-orchestrator.ts) — ausente enquanto só o
  // Roboflow estiver configurado; 'ambos' quando o modelo próprio (Fase 2)
  // concordar com o Roboflow na mesma região da imagem.
  detectionSource?: 'roboflow' | 'custom-model' | 'ambos';

  timestamps: AnomalyTimestamps;
}
