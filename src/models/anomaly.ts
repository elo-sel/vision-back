import { Collection } from 'fireorm';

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

@Collection('anomalies')
export class Anomaly {
  id: string;
  projectId: string;
  unitId: string;
  type: string;
  deltaT: number;
  severity: 'Crítico' | 'Médio' | 'Baixo';
  status: 'Pendente' | 'Em Análise' | 'Falso Positivo' | 'Resolvido';
  
  location: AnomalyLocation;
  coordinates: GeoCoordinates;

  irUrl: string; // Firebase Storage URL
  irCloudinaryUrl?: string; // Fallback
  
  rgbUrl: string; // Digital Twin URL
  rgbCloudinaryUrl?: string; // Fallback
  
  boundingBox: BoundingBox;
  affectedArea?: number;
  
  timestamps: AnomalyTimestamps;
}
