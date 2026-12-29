/** Reduce la foto del celular y la convierte a JPEG, en base64. */
export async function toJpeg(file: File, maxSide = 1600): Promise<string> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d')!;
  // Las zonas transparentes quedarían negras en JPEG.
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
}

export const UNREADABLE_PHOTO = 'No se pudo leer la foto. Toma otra o elige una imagen JPG o PNG.';
