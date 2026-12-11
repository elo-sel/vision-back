import exifr from 'exifr';

export interface GpsCoordinates {
  lat: number;
  lng: number;
}

/**
 * Extrai coordenadas GPS do EXIF de uma imagem, quando presentes. Câmeras
 * térmicas de drone costumam embutir GPS no JPEG exportado, mas isso não é
 * garantido (depende do equipamento e da calibração no voo) — por isso
 * NUNCA lança erro: retorna null quando o dado está ausente ou ilegível,
 * e quem consome (ai-service.ts) deve funcionar normalmente sem ele.
 */
export const extractGpsCoordinates = async (imageBuffer: Buffer): Promise<GpsCoordinates | null> => {
  try {
    const gps = await exifr.gps(imageBuffer);
    if (!gps || typeof gps.latitude !== 'number' || typeof gps.longitude !== 'number') {
      return null;
    }
    return { lat: gps.latitude, lng: gps.longitude };
  } catch {
    return null;
  }
};

export interface CameraPose {
  lat: number;
  lng: number;
  relativeAltitude: number; // metros acima do solo (AGL) no momento da captura
  gimbalYaw: number; // graus, 0 = Norte, sentido horário (convenção DJI)
  gimbalPitch: number; // graus, 0 = horizontal, -90 = reto para baixo (convenção DJI)
  gimbalRoll: number; // graus
  focalLength35mm: number; // distância focal equivalente a 35mm (mm)
  imageWidth: number;
  imageHeight: number;
}

/**
 * Extrai a pose completa da câmera (posição + orientação do gimbal) do
 * XMP de fotos de drone DJI — usado para projetar as coordenadas GPS de
 * uma anomalia na posição correta em pixels dessa foto específica
 * (utils/cameraProjection.ts no front replica essa mesma matemática).
 *
 * Só funciona com fotos que carregam os metadados de voo da DJI
 * (GimbalYawDegree, GimbalPitchDegree, RelativeAltitude etc.) — outras
 * câmeras/apps de edição costumam apagar esses campos. Por isso, assim
 * como extractGpsCoordinates, NUNCA lança erro: retorna null quando
 * qualquer campo necessário está ausente, e quem consome decide o que
 * fazer (ex: pedir outra foto).
 */
export const extractCameraPose = async (imageBuffer: Buffer): Promise<CameraPose | null> => {
  try {
    const data = await exifr.parse(imageBuffer, true);
    if (!data) return null;

    const {
      latitude, longitude, RelativeAltitude,
      GimbalYawDegree, GimbalPitchDegree, GimbalRollDegree,
      FocalLengthIn35mmFormat, ImageWidth, ImageHeight,
      ExifImageWidth, ExifImageHeight,
    } = data;

    const width = ImageWidth ?? ExifImageWidth;
    const height = ImageHeight ?? ExifImageHeight;

    const values = [
      latitude, longitude, RelativeAltitude,
      GimbalYawDegree, GimbalPitchDegree, GimbalRollDegree,
      FocalLengthIn35mmFormat, width, height,
    ];
    if (values.some(v => typeof v !== 'number' || Number.isNaN(v))) {
      return null;
    }

    return {
      lat: latitude,
      lng: longitude,
      relativeAltitude: RelativeAltitude,
      gimbalYaw: GimbalYawDegree,
      gimbalPitch: GimbalPitchDegree,
      gimbalRoll: GimbalRollDegree,
      focalLength35mm: FocalLengthIn35mmFormat,
      imageWidth: width,
      imageHeight: height,
    };
  } catch {
    return null;
  }
};
