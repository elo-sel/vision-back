import { createCanvas } from '@napi-rs/canvas';

/**
 * Renderiza a primeira página de um PDF para PNG, em Node, sem depender de
 * binários externos (poppler/ghostscript) — só `pdfjs-dist` + `@napi-rs/canvas`
 * (pacotes npm puros, portáveis para qualquer ambiente de deploy).
 *
 * Necessário porque plantas de layout exportadas de CAD/DWG e comprimidas
 * por ferramentas como iLovePDF costumam vir sem nenhuma camada de texto
 * (a folha inteira vira um raster dentro do PDF) — não dá pra extrair dado
 * nenhum com `pdftotext`/regex, só lendo a imagem renderizada.
 *
 * `pdfjs-dist` é ESM-only (sem build CommonJS) — o projeto compila para
 * CommonJS, então o import precisa ser dinâmico mesmo dentro de um módulo CJS.
 *
 * Sem teste automatizado próprio: o import ESM dinâmico acaba executando
 * `import.meta.url` dentro do pdfjs-dist, que o transform CJS do ts-jest
 * não consegue interpretar (mesmo dinâmico, Jest intercepta o `import()`).
 * Funciona normalmente em runtime real (tsx/Node) — validado manualmente
 * contra uma planta de layout real antes de entrar em produção. Quem
 * consome esta função (layout-extraction-service.ts) tem essa dependência
 * mockada nos próprios testes.
 */
export const renderFirstPageToPng = async (pdfBuffer: Buffer, scale = 2.0): Promise<Buffer> => {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');

  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBuffer) });
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale });

  const canvas = createCanvas(viewport.width, viewport.height);
  const ctx = canvas.getContext('2d');

  // `@napi-rs/canvas` implementa a mesma API 2D do browser, mas com tipos
  // próprios — o pdfjs só espera um canvas/contexto "duck-typed", daí o cast.
  await page.render({
    canvas: canvas as unknown as HTMLCanvasElement,
    canvasContext: ctx as unknown as CanvasRenderingContext2D,
    viewport,
  }).promise;

  return canvas.toBuffer('image/png');
};
