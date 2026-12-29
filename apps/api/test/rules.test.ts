import { describe, expect, it } from 'vitest';
import { evaluate, type PassRules } from '../src/modules/access/rules.js';

// Lunes y viernes de 08:00 a 14:00, durante marzo (hora de la Ciudad de México, UTC-6).
const recurring: PassRules = {
  kind: 'recurring',
  validFrom: new Date('2026-03-02T06:00:00Z'),
  validUntil: new Date('2026-04-01T06:00:00Z'),
  weekdays: [1, 5],
  dailyStart: '08:00',
  dailyEnd: '14:00',
  revokedAt: null,
};

describe('vigencia de pases', () => {
  it.each([
    ['2026-03-02T13:59:00Z', 'outside_schedule'], // lunes 07:59
    ['2026-03-02T14:00:00Z', 'granted'], // lunes 08:00
    ['2026-03-02T19:59:00Z', 'granted'], // lunes 13:59
    ['2026-03-02T20:00:00Z', 'outside_schedule'], // lunes 14:00
    ['2026-03-03T16:00:00Z', 'outside_schedule'], // martes
    ['2026-03-07T02:00:00Z', 'outside_schedule'], // sábado en UTC, viernes 20:00 local
    ['2026-03-02T05:59:00Z', 'not_yet_valid'],
    ['2026-04-01T06:00:00Z', 'expired'],
  ])('%s → %s', (instant, expected) => {
    expect(evaluate(recurring, new Date(instant))).toBe(expected);
  });

  it('la revocación tiene prioridad', () => {
    expect(evaluate({ ...recurring, revokedAt: new Date() }, new Date('2027-01-01T00:00:00Z'))).toBe('revoked');
  });
});
