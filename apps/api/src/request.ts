import { z } from 'zod';
import { HttpError } from './errors.js';

/** Valida el id de la ruta; uno mal formado se responde como inexistente. */
export function idParam(value: unknown, notFound: () => HttpError): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

/** Traduce la violación de unicidad de correo o teléfono. */
export async function unique<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw new HttpError(409, 'Ese correo o teléfono ya está registrado');
    }
    throw error;
  }
}
