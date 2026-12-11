import { jest, describe, it, expect } from '@jest/globals';
import exifr from 'exifr';
import { extractGpsCoordinates, extractCameraPose } from '../exif';

jest.mock('exifr');
const mockedExifr = exifr as jest.Mocked<typeof exifr>;

// Campos reais extraídos do XMP de uma foto de referência de usina real
// (DJI FC2403) — mesmos nomes e valores usados na validação da matemática
// de projeção (utils/cameraProjection.ts no front).
const REAL_DJI_XMP_FIELDS = {
  latitude: -20.3670829,
  longitude: -45.6534635,
  RelativeAltitude: 58,
  GimbalYawDegree: -135.6,
  GimbalPitchDegree: -26.1,
  GimbalRollDegree: 0,
  FocalLengthIn35mmFormat: 24,
  ImageWidth: 4056,
  ImageHeight: 3040,
};

describe('extractGpsCoordinates', () => {
  it('retorna lat/lng quando o EXIF tem GPS', async () => {
    mockedExifr.gps.mockResolvedValue({ latitude: -23.55, longitude: -46.63 });

    const result = await extractGpsCoordinates(Buffer.from('img'));

    expect(result).toEqual({ lat: -23.55, lng: -46.63 });
  });

  it('retorna null quando a imagem não tem GPS no EXIF (nunca lança erro)', async () => {
    mockedExifr.gps.mockResolvedValue(undefined as any);

    const result = await extractGpsCoordinates(Buffer.from('img'));

    expect(result).toBeNull();
  });

  it('retorna null se o exifr lançar erro (buffer inválido/corrompido)', async () => {
    mockedExifr.gps.mockRejectedValue(new Error('formato inválido'));

    const result = await extractGpsCoordinates(Buffer.from('não é uma imagem'));

    expect(result).toBeNull();
  });
});

describe('extractCameraPose', () => {
  it('extrai a pose completa de uma foto real de drone DJI (XMP com dados de voo)', async () => {
    mockedExifr.parse.mockResolvedValue(REAL_DJI_XMP_FIELDS as any);

    const pose = await extractCameraPose(Buffer.from('img'));

    expect(pose).toEqual({
      lat: -20.3670829,
      lng: -45.6534635,
      relativeAltitude: 58,
      gimbalYaw: -135.6,
      gimbalPitch: -26.1,
      gimbalRoll: 0,
      focalLength35mm: 24,
      imageWidth: 4056,
      imageHeight: 3040,
    });
  });

  it('retorna null quando faltam os metadados de voo da DJI (ex: foto sem gimbal/GPS)', async () => {
    mockedExifr.parse.mockResolvedValue({ latitude: -20.36, longitude: -45.65 } as any); // sem GimbalYawDegree etc.

    const pose = await extractCameraPose(Buffer.from('img'));

    expect(pose).toBeNull();
  });

  it('retorna null se o exifr lançar erro', async () => {
    mockedExifr.parse.mockRejectedValue(new Error('formato inválido'));

    const pose = await extractCameraPose(Buffer.from('não é uma imagem'));

    expect(pose).toBeNull();
  });

  it('usa ExifImageWidth/Height como fallback quando ImageWidth/Height não vêm no XMP', async () => {
    const { ImageWidth: _w, ImageHeight: _h, ...rest } = REAL_DJI_XMP_FIELDS;
    mockedExifr.parse.mockResolvedValue({ ...rest, ExifImageWidth: 4056, ExifImageHeight: 3040 } as any);

    const pose = await extractCameraPose(Buffer.from('img'));

    expect(pose?.imageWidth).toBe(4056);
    expect(pose?.imageHeight).toBe(3040);
  });
});
