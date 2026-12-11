import { Collection } from 'fireorm';

export class SubUnit {
  id: string;
  name: string;
  capacity: string;
  moduleCount: string;
  stringCount: string;
  inverterModel: string;
  layoutFileUri: string; // gs://bucket/projetos/layouts/...dwg
  layoutFileCloudinaryUrl?: string; // Fallback
}

export class Financials {
  equipmentCost: string;
  installationCost: string;
  proposalValue: string;
  proposalDate?: string;
  clientName?: string;
}

export class Execution {
  pilotName: string;
  flightDate: Date;
  executionStartDate?: string;
  executionEndDate?: string;
  teamNotes?: string;
  reportNotes: string;
}

export class Timestamps {
  createdAt: Date;
  lastUpdated: Date;
}

export class CameraPose {
  lat: number;
  lng: number;
  relativeAltitude: number; // metros acima do solo (AGL) na captura
  gimbalYaw: number; // graus, 0 = Norte, sentido horário (convenção DJI)
  gimbalPitch: number; // graus, 0 = horizontal, -90 = reto para baixo (convenção DJI)
  gimbalRoll: number;
  focalLength35mm: number; // distância focal equivalente a 35mm (mm)
  imageWidth: number;
  imageHeight: number;
}

/**
 * Foto aérea de referência da usina inteira (não é o par IR+RGB por
 * anomalia — é uma única foto ampla, geralmente em perspectiva/oblíqua,
 * usada como pano de fundo da "Visão Geral da Usina" no front. A pose da
 * câmera (GPS + altitude + ângulo do gimbal) vem do XMP da DJI e é o que
 * permite projetar a posição de cada anomalia nela — ver
 * utils/cameraProjection.ts no front.
 */
export class OverviewPhoto {
  url: string; // Firebase Storage URL
  cloudinaryUrl?: string; // Fallback
  pose: CameraPose;
}

@Collection('projects')
export class Project {
  id: string;
  name: string;
  assetType: 'UFV' | 'COMPLEXO';
  currentStep: number;
  subUnits: SubUnit[];
  financials: Financials;
  execution: Execution;
  overviewPhoto?: OverviewPhoto;
  timestamps: Timestamps;
}
