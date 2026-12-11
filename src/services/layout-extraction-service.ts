import { GoogleGenAI, createUserContent, createPartFromBase64, Type } from '@google/genai';
import { renderFirstPageToPng } from '../utils/pdfToImage';
import { ExtractedLayoutData } from '../types/layout-extraction';

// ⚠️ Nomes de modelo Gemini mudam com o tempo (Google costuma descontinuar
// versões ~1 ano após o lançamento) — "gemini-2.0-flash" já foi descontinuado
// (confirmado via erro 404 da própria API em 2026-09-30). Por isso o padrão
// aqui é o alias "-latest", que o Google mantém sempre apontando pro modelo
// Flash recomendado do momento — evita esse problema se repetir. Ainda assim,
// confirme em ai.google.dev/gemini-api/docs/models se o alias ainda existir.
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';

const EXTRACTION_PROMPT = `Esta imagem é a folha de uma "Planta de Distribuição de Strings" de uma usina fotovoltaica (projeto elétrico executivo). Ela costuma ter uma tabela de resumo/totalização (título "RESUMO" ou similar, geralmente no canto da folha) com uma linha de "Totalização" (ou "Total") ao final, e um título/bloco de identificação do documento.

Se houver mais de uma tabela ou mais de uma usina/UFV listada (ex: uma tabela "RESUMO DAS USINAS" comparando várias UFVs lado a lado), use APENAS a coluna/tabela que corresponde à UFV citada no título do documento — nunca misture números de UFVs diferentes.

Leia esses elementos e extraia os dados agregados da usina (ou UFV) inteira, da linha de "Totalização"/total — não de uma mesa/fileira/inversor específico:
- name: nome da usina/UFV, do título do documento (ex: "UFV Rio Minas XIV (B)")
- capacity: potência total INSTALADA em MWp (CC/DC — não a potência CA de saída do inversor, se as duas estiverem listadas separadamente). Se o documento mostrar em kWp, converta dividindo por 1000. Retorne só o número, com ponto decimal (ex: "1.32"), sem unidade.
- moduleCount: quantidade total de módulos da usina, da linha de Totalização
- stringCount: quantidade total de strings da usina, da linha de Totalização
- inverterModel: marca/modelo do inversor, SÓ se estiver explicitamente escrito (ex: "Sungrow SG250HX") — numeração genérica de zona/inversor (ex: "Inversor 1", "Inversor 2") não conta como modelo

Regras de formato, importantes:
- Cada campo deve ser um valor único e simples (um número ou um texto curto) — NUNCA um intervalo, fração, lista ou múltiplas opções separadas por "/", "-" ou "ou".
- Se um campo não estiver visível, legível, ou você não tiver certeza de qual valor usar, retorne null para ele — nunca invente, estime ou escolha entre valores ambíguos.
- A resposta JSON deve sempre incluir as 5 chaves (name, capacity, moduleCount, stringCount, inverterModel), mesmo quando o valor for null.`;

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING, nullable: true },
    capacity: { type: Type.STRING, nullable: true },
    moduleCount: { type: Type.STRING, nullable: true },
    stringCount: { type: Type.STRING, nullable: true },
    inverterModel: { type: Type.STRING, nullable: true },
  },
};

// Em testes reais, chamadas multimodais (com imagem) pro Gemini retornam
// 503 "high demand" com frequência real, mesmo a API dizendo que é
// temporário — poucas tentativas com espera curta resolvem a maioria dos
// casos sem custar muito mais tempo pro operador do que uma falha direta.
// 429 (RESOURCE_EXHAUSTED) fica de fora do retry de propósito: em testes,
// veio de uma cota DIÁRIA (não por minuto) do tier gratuito — tentar de
// novo em segundos não resolve, só desperdiça mais da cota já curta.
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 2000;

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const isRetryableStatus = (error: unknown): boolean => {
  const status = (error as { status?: number })?.status;
  return status === 503;
};

/**
 * A mensagem de erro do SDK do Gemini vem como uma string JSON crua (ex:
 * `{"error":{"code":429,"status":"RESOURCE_EXHAUSTED",...}}`) — nada
 * amigável pra mostrar pro operador no formulário. Detecta os casos mais
 * comuns vistos em testes reais e devolve uma mensagem clara; cai pro erro
 * original quando não reconhece o formato.
 */
const buildFriendlyErrorMessage = (error: unknown): string => {
  const raw = error instanceof Error ? error.message : String(error);
  const status = (error as { status?: number })?.status;

  if (status === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    if (raw.includes('PerDay') || raw.includes('per day') || raw.includes('generate_content_free_tier')) {
      return 'Cota diária gratuita da IA de extração foi atingida — tente novamente amanhã ou habilite faturamento no Google AI Studio para aumentar o limite.';
    }
    return 'Limite de uso da IA de extração atingido no momento — tente novamente em alguns instantes.';
  }
  if (status === 503) {
    return 'A IA de extração está indisponível no momento (alta demanda) — tente novamente em alguns instantes.';
  }
  return raw;
};

/**
 * Extração automática de dados de plantas de layout (PDF) via IA
 * multimodal (Gemini) — ver docs/layout_extraction.md para o porquê dessa
 * abordagem (esses PDFs, exportados de CAD e comprimidos, costumam vir sem
 * nenhuma camada de texto: não dá pra extrair com pdftotext/regex, só lendo
 * a página renderizada como imagem).
 *
 * Desligado por padrão (GEMINI_API_KEY ausente): quem chama deve tratar
 * `isConfigured() === false` deixando o operador preencher os campos
 * manualmente, sem quebrar o cadastro da usina — a extração é um atalho,
 * nunca um requisito.
 */
export class LayoutExtractionService {
  isConfigured(): boolean {
    return !!process.env.GEMINI_API_KEY;
  }

  async extract(pdfBuffer: Buffer): Promise<ExtractedLayoutData> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY não configurada — extração automática de layout está desligada.');
    }

    const pageImage = await renderFirstPageToPng(pdfBuffer);
    const ai = new GoogleGenAI({ apiKey });

    let response;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        response = await ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: createUserContent([
            EXTRACTION_PROMPT,
            createPartFromBase64(pageImage.toString('base64'), 'image/png'),
          ]),
          config: {
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
          },
        });
        break;
      } catch (error) {
        const isLastAttempt = attempt === MAX_ATTEMPTS;
        if (!isRetryableStatus(error) || isLastAttempt) {
          throw new Error(buildFriendlyErrorMessage(error), { cause: error });
        }
        console.error(`⚠️ Gemini indisponível (tentativa ${attempt}/${MAX_ATTEMPTS}), tentando de novo em ${RETRY_DELAY_MS}ms:`, error);
        await sleep(RETRY_DELAY_MS * attempt);
      }
    }

    const text = response?.text;
    if (!text) {
      throw new Error('A IA não retornou dados extraídos para este documento.');
    }

    const parsed = JSON.parse(text) as Record<string, string | null>;
    return {
      name: parsed.name ?? undefined,
      capacity: parsed.capacity ?? undefined,
      moduleCount: parsed.moduleCount ?? undefined,
      stringCount: parsed.stringCount ?? undefined,
      inverterModel: parsed.inverterModel ?? undefined,
    };
  }
}
