# 📐 Extração Automática de Layout (PDF → dados da UFV)

## 🎯 1. Propósito
Na Etapa 1 do wizard de cadastro de projeto (front, `plantas/novo/page.tsx`),
o operador anexa o PDF da "Planta de Distribuição de Strings" de cada UFV.
Este documento explica como o back-end extrai automaticamente dessa planta
os dados agregados (nome, potência, quantidade de módulos, quantidade de
strings, inversor) para pré-preencher o formulário — o operador sempre
revisa/corrige antes de avançar, nunca é um dado travado.

## 🧱 2. Por que não dá pra usar `pdftotext` + regex
Plantas de layout exportadas de CAD/DWG e depois comprimidas por
ferramentas como o iLovePDF costumam perder toda a camada de texto — a
folha inteira vira um único raster dentro do PDF. Confirmado num documento
real de teste: `pdftotext` retornou 0 caracteres e `pdffonts` não listou
nenhuma fonte embutida. Ou seja, **não existe texto para extrair** — só dá
para ler o conteúdo olhando a página como imagem.

## 🔄 3. Pipeline
1. `utils/pdfToImage.ts` — renderiza a primeira página do PDF para PNG, em
   Node, usando `pdfjs-dist` (parsing/renderização do PDF) + `@napi-rs/canvas`
   (canvas nativo compatível com o que o pdfjs-dist v6 espera em Node — o
   pacote `canvas`/`node-canvas`, já usado em outra parte do projeto, **não**
   é compatível com o `NodeCanvasFactory` interno do pdfjs-dist v6, que
   importa `@napi-rs/canvas` internamente; por isso os dois pacotes coexistem
   no projeto, cada um usado só onde é compatível). Sem dependência de
   binários externos (poppler/ghostscript) — só pacotes npm, portável para
   qualquer ambiente de deploy.
2. `services/layout-extraction-service.ts` — envia a imagem renderizada
   para um modelo Gemini multimodal (`@google/genai`), com um prompt
   pedindo para ler a tabela de resumo/totalização e o título do documento,
   e `responseSchema` forçando saída em JSON estruturado
   (`ExtractedLayoutData`, `types/layout-extraction.ts`).
3. `services/project-service.ts` (`extractLayoutFromPdf`) — orquestra: sobe
   o PDF original para o Cloudinary (`StorageService.uploadRawFile`,
   `resource_type: 'raw'` — guarda o arquivo como está, sem tentar
   rasterizar como o Cloudinary faz por padrão para uploads `image`) e,
   **em paralelo conceitualmente independente**, tenta a extração.

## 🛡️ 4. Design: extração é sempre best-effort
O upload do PDF **nunca falha por causa da IA**. Três cenários:
- `GEMINI_API_KEY` ausente → upload ok, `extracted: null`,
  `extractionError` explicando que a extração automática está desligada.
- IA configurada mas falha (quota, rede, JSON inválido, modelo indisponível)
  → upload ok, erro logado, `extracted: null`, `extractionError` com a
  mensagem.
- IA responde, mas o documento não tem um campo específico (ex: muita
  planta não identifica marca/modelo do inversor, só numeração genérica de
  zona) → esse campo especificamente vem `null`/ausente; os demais que
  foram encontrados são preenchidos normalmente.

Em todos os casos o operador consegue prosseguir preenchendo manualmente —
a extração é um atalho, nunca um requisito bloqueante.

## ⚙️ 5. Configuração
```
GEMINI_API_KEY=sua_api_key         # ausente = extração desligada, upload continua funcionando
GEMINI_MODEL=gemini-flash-latest   # opcional — alias sempre atualizado pelo Google (ver seção 7)
```

> ⚠️ Nomes de modelo Gemini mudam com o tempo (Google costuma descontinuar
> versões ~1 ano após o lançamento). O padrão usa o alias `-latest` em vez
> de uma versão fixa — ver seção 7 para o porquê.

## 🌐 6. Rota
`POST /projects/:id/layout-extraction` (multipart, campo `layout`, PDF até
20MB) — `STAFF_ROLES` apenas. Resposta:
```typescript
interface LayoutExtractionResult {
  layoutFileCloudinaryUrl: string;
  extracted: ExtractedLayoutData | null; // { name?, capacity?, moduleCount?, stringCount?, inverterModel? }
  extractionError?: string;
}
```

## 🚦 7. Tier gratuito: cota DIÁRIA muito curta (visto em teste real)
Testando com uma chave nova do Google AI Studio em 2026-09-30:
- `gemini-2.0-flash` (nosso valor padrão original) já tinha sido
  descontinuado — a própria API respondeu 404 indicando `gemini-3.8-flash`
  como substituto.
- Chaves novas também não têm mais acesso a modelos antigos estáveis como
  `gemini-2.5-flash` (404 "no longer available to new users") — são
  direcionadas pro modelo mais recente, que muda com frequência. Por isso o
  padrão deste projeto é o alias `gemini-flash-latest`, que o Google
  mantém sempre apontando pro Flash recomendado do momento, em vez de fixar
  uma versão que vai ficar obsoleta de novo.
- O tier gratuito tem uma cota de **20 requisições por dia** para o modelo
  mais recente (`GenerateRequestsPerDayPerProjectPerModel-FreeTier` — erro
  429 `RESOURCE_EXHAUSTED`), não por minuto. É fácil esgotar isso só
  testando manualmente, e é baixo demais pra uso real em produção (um
  operador cadastrando algumas UFVs no mesmo dia já estoura). Muitos dos
  erros 503 "alta demanda" observados no mesmo teste provavelmente também
  eram reflexo dessa mesma cota apertada do tier gratuito, não demanda
  genuína da infraestrutura do Google.
- **Antes de usar em produção, habilite faturamento (billing) no Google AI
  Studio / Google Cloud** para essa chave — sem isso, a extração vai falhar
  na maior parte das tentativas reais.
- `LayoutExtractionService` já trata isso: erro 429 nunca é retentado
  automaticamente (retentar em segundos não resolve uma cota diária), e a
  mensagem devolvida em `extractionError` já diferencia "cota diária
  esgotada" de outros tipos de falha.
- **Observação em aberto:** em 2 das poucas respostas reais obtidas com a
  chave de teste (fora do erro 503/429), o campo `stringCount` voltou
  malformado (`"72/null"` em vez de `"72"`), e `capacity`/`moduleCount`/
  `inverterModel` vieram ausentes — apesar de um teste em modo texto-livre
  (sem `responseSchema`) ter mostrado que o modelo lê a tabela
  perfeitamente. Não foi possível confirmar se isso é um problema
  específico da combinação `responseSchema` + imagem sob throttling, ou
  coincidência — vale re-testar com uma cota saudável (billing habilitado)
  antes de confiar cegamente na extração em produção.
