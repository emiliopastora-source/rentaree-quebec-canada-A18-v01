/**
 * Re-codificación de imágenes en el navegador, antes de subirlas.
 *
 * Dibujar en un canvas y exportar JPEG descarta los metadatos EXIF: posición GPS,
 * modelo del aparato, fecha. `imageOrientation: 'from-image'` aplica antes la
 * orientación EXIF, así que una foto de móvil no sale girada.
 */

/** Lado mayor de una foto de propiedad: nítida a pantalla completa, unas 10 veces más ligera. */
export const FOTO_LADO_MAX = 2048;
const CALIDAD_JPEG = 0.85;

/**
 * Dibuja un recorte de la imagen a `ancho` × `alto` px y lo devuelve como JPEG.
 * El fondo de las imágenes con transparencia es el crema de la carta (un JPEG no
 * tiene alfa).
 */
export async function aJpeg(
  bmp: ImageBitmap,
  recorte: { x: number; y: number; ancho: number; alto: number },
  ancho: number,
  alto: number,
  calidad = CALIDAD_JPEG,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--cream').trim() || 'white';
  ctx.fillRect(0, 0, ancho, alto);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, recorte.x, recorte.y, recorte.ancho, recorte.alto, 0, 0, ancho, alto);
  return await new Promise<Blob>((ok, ko) =>
    canvas.toBlob((b) => (b ? ok(b) : ko(new Error('JPEG encoding failed'))), 'image/jpeg', calidad),
  );
}

/**
 * Reduce una foto a `ladoMax` px en su lado mayor (nunca la amplía) y la
 * re-codifica como JPEG sin metadatos.
 */
export async function reducirFoto(archivo: Blob, ladoMax = FOTO_LADO_MAX): Promise<Blob> {
  const bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  try {
    const escala = Math.min(1, ladoMax / Math.max(bmp.width, bmp.height));
    const ancho = Math.round(bmp.width * escala);
    const alto = Math.round(bmp.height * escala);
    return await aJpeg(bmp, { x: 0, y: 0, ancho: bmp.width, alto: bmp.height }, ancho, alto);
  } finally {
    bmp.close();
  }
}
