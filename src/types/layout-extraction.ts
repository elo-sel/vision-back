/**
 * Contrato de saída da extração automática de layout (plantas de
 * distribuição de strings em PDF, ver docs/layout_extraction.md). Todo
 * campo é opcional — nem todo documento traz todos os dados (ex: muita
 * planta não identifica marca/modelo do inversor, só numeração genérica),
 * e a IA nunca deve inventar um valor que não está no documento.
 */
export interface ExtractedLayoutData {
  name?: string; // Nome da usina/UFV, do título do documento
  capacity?: string; // Potência total instalada em MWp (CC), só o número
  moduleCount?: string; // Quantidade total de módulos
  stringCount?: string; // Quantidade total de strings
  inverterModel?: string; // Marca/modelo do inversor, quando explicitado
}
