import { Collection, SubCollection, ISubCollection } from 'fireorm';
import { Anomaly } from './anomaly';

export class TechnicalData {
  envTemp: string;
  envWind: string;
  envClouds: string;
  envIrradiance?: string;
  cameraModel: string;
  cameraResolution?: string;
  droneModel?: string;
  calibrationValidUntil?: string;
  emissivity: string;
  reflectedTemp?: string;
  technique?: string;
  viewAngle?: string;
  standards: string;
}

export class InspectionTimestamps {
  createdAt: Date;
  processedAt?: Date;
}

@Collection('inspections')
export class Inspection {
  id: string;
  unitId: string; // ForeignKey: SubUnit.id
  projectId: string; // ForeignKey: Project.id
  status: 'Aguardando Upload' | 'Em Processamento' | 'Concluída';
  inspector: string;
  healthScore?: number;
  technicalData: TechnicalData;
  timestamps: InspectionTimestamps;

  @SubCollection(Anomaly, 'anomalies')
  anomalies: ISubCollection<Anomaly>;
}
