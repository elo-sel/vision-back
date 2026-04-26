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

@Collection('projects')
export class Project {
  id: string;
  name: string;
  assetType: 'UFV' | 'COMPLEXO';
  currentStep: number;
  subUnits: SubUnit[];
  financials: Financials;
  execution: Execution;
  timestamps: Timestamps;
}
