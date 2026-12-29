import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Response } from 'express';
import { HttpError } from '../../errors.js';

const MAX_RECEIPT = 5 * 1024 * 1024;

/** La app siempre envía JPEG; se comprueba el contenido, no lo que diga el cliente. */
function decodeReceipt(base64: string): Buffer {
  const file = Buffer.from(base64, 'base64');
  if (file[0] !== 0xff || file[1] !== 0xd8 || file[2] !== 0xff) throw new HttpError(400, 'El comprobante debe ser una foto');
  if (file.length > MAX_RECEIPT) throw new HttpError(400, 'La foto es demasiado grande');
  return file;
}

/** Guarda la foto y ejecuta `work` con su nombre; si falla, la borra. */
export async function withReceipt<T>(uploadsDir: string, base64: string, id: string, work: (name: string) => Promise<T>) {
  const file = decodeReceipt(base64);
  const name = `${id}.jpg`;
  await mkdir(uploadsDir, { recursive: true });
  await writeFile(join(uploadsDir, name), file);
  try {
    return await work(name);
  } catch (error) {
    await rm(join(uploadsDir, name), { force: true });
    throw error;
  }
}

export function sendReceipt(res: Response, uploadsDir: string, name: string): void {
  // La carpeta puede estar dentro de una oculta (.uploads).
  res.sendFile(resolve(uploadsDir, name), { dotfiles: 'allow' });
}
