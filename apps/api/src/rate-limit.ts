import { HttpError } from './errors.js';

/** Ventana fija en memoria; suficiente para una sola instancia de la API. */
export function rateLimiter(max: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  const current = (key: string) => {
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      if (hits.size > 10_000) {
        for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      }
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    return entry;
  };
  return {
    /** Cuenta un intento y lo rechaza si la ventana ya está llena. */
    consume(key: string): void {
      const entry = current(key);
      if (entry.count >= max) throw new HttpError(429, 'Demasiados intentos. Espera unos minutos.');
      entry.count++;
    },
    reset(key: string): void {
      hits.delete(key);
    },
  };
}
