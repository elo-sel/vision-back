import { createCanvas, loadImage } from 'canvas';

export interface Box {
  xmin: number;
  ymin: number;
  xmax: number;
  ymax: number;
}

/**
 * Desenha caixas delimitadoras sobre uma imagem
 * @param imageBuffer Buffer da imagem original
 * @param boxes Lista de caixas detectadas
 * @returns Buffer da imagem processada
 */
export const drawBoundingBoxes = async (imageBuffer: Buffer, boxes: Box[]): Promise<Buffer> => {
  const image = await loadImage(imageBuffer);
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext('2d');

  // Desenha a imagem original
  ctx.drawImage(image, 0, 0);

  // Estilo da caixa
  ctx.strokeStyle = '#FF0000'; // Vermelho conforme Regra 4.4
  ctx.lineWidth = Math.max(image.width, image.height) * 0.005; // Linha proporcional

  boxes.forEach(box => {
    const width = box.xmax - box.xmin;
    const height = box.ymax - box.ymin;
    
    // Desenha o retângulo
    ctx.strokeRect(box.xmin, box.ymin, width, height);

    // Opcional: Adicionar label ou probabilidade se necessário
  });

  return canvas.toBuffer('image/jpeg');
};

/**
 * Dimensões reais da imagem, usadas para converter as coordenadas
 * normalizadas (0 a 1, Regra 6 do AGENTS.md) de volta para pixels antes de
 * desenhar as bounding boxes.
 */
export const getImageDimensions = async (imageBuffer: Buffer): Promise<{ width: number; height: number }> => {
  const image = await loadImage(imageBuffer);
  return { width: image.width, height: image.height };
};
