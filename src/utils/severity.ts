export type Severity = 'Crítico' | 'Médio' | 'Baixo';

const STRUCTURAL_CRITICAL_TYPES = ['Módulo Trincado', 'String Inativa', 'Diodo Bypass Aberto', 'Polaridade Invertida'];
const SHADOW_TYPES = ['Sombreamento'];

export interface SeverityInput {
  type: string;
  deltaT?: number;
  affectedArea?: number; // Percentual (0 a 100) da área do módulo afetada
}

/**
 * Classificação de severidade conforme Regra 4 (IEC TS 62446-3) e Regra 8
 * (Sujeira vs. Sombreamento) do AGENTS.md — fonte única usada tanto para
 * detecções com ΔT real (Fase 2) quanto para o proxy de ΔT por classe do
 * modelo pré-treinado (Fase 0, ver roboflow-provider.ts).
 *
 * ⚠️ Os limiares de área para Sombreamento (80%/50%) são uma suposição
 * inicial — ainda não formalizada pelo produto. Ajustar quando definido.
 */
export const determineSeverity = ({ type, deltaT, affectedArea }: SeverityInput): Severity => {
  if (STRUCTURAL_CRITICAL_TYPES.includes(type)) return 'Crítico';

  if (SHADOW_TYPES.includes(type) && affectedArea !== undefined) {
    if (affectedArea >= 80) return 'Crítico';
    if (affectedArea >= 50) return 'Médio';
    return 'Baixo';
  }

  const effectiveDeltaT = deltaT ?? 0;
  if (effectiveDeltaT >= 40) return 'Crítico';
  if (effectiveDeltaT >= 10) return 'Médio';
  return 'Baixo';
};
