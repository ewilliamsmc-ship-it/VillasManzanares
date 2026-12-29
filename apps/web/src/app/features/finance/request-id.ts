/** UUID v4. `crypto.randomUUID` no existe al abrir la app por HTTP desde otro equipo. */
export const newRequestId = () =>
  '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (digit) =>
    (Number(digit) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(digit) / 4)))).toString(16),
  );
