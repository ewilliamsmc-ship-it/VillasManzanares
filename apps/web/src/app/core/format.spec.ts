import type { Pass } from '@vm/shared';
import { describePeriod, describeSchedule, formatMoney, localInput } from './format';

describe('formato', () => {
  it('usa la hora de la Ciudad de México', () => {
    expect(localInput(new Date('2026-03-03T02:05:00Z'))).toBe('2026-03-02T20:05');
  });

  it('muestra el último día incluido de un pase recurrente', () => {
    const text = describeSchedule({
      kind: 'recurring', weekdays: [1, 5], dailyStart: '08:00', dailyEnd: '14:00',
      validFrom: '2026-03-02T06:00:00Z', validUntil: '2026-04-01T06:00:00Z',
    } as Pass);
    expect(text).toContain('Lun, Vie de 08:00 a 14:00');
    expect(text).toContain('31 mar 2026');
  });
});

describe('dinero y periodos', () => {
  it('no cambia de día las fechas sin hora', () => {
    expect(describePeriod('2026-03-01', '2026-03-15')).toBe('1 mar 2026 al 15 mar 2026');
  });

  it('muestra pesos', () => {
    expect(formatMoney(1500.5)).toBe('$1,500.50');
  });
});
