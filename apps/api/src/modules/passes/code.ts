import { createHash, createHmac } from 'node:crypto';

// Base32 de Crockford: sin I, L, O ni U para evitar confusiones al teclear.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 80 bits derivados del secreto del servidor; la base solo guarda su hash. */
export function passCode(secret: string, passId: string, version: number): string {
  const digest = createHmac('sha256', secret).update(`${passId}:${version}`).digest();
  let bits = 0n;
  for (const byte of digest.subarray(0, 10)) bits = (bits << 8n) | BigInt(byte);
  let code = '';
  for (let shift = 75n; shift >= 0n; shift -= 5n) code += ALPHABET[Number((bits >> shift) & 31n)];
  return code.match(/.{4}/g)!.join('-');
}

export function hashCode(code: string): string {
  const normalized = code.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return createHash('sha256').update(normalized).digest('hex');
}
