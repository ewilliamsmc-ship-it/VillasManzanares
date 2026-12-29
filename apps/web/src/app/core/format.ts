import { TIME_ZONE, type Pass } from '@vm/shared';

const dateTime = new Intl.DateTimeFormat('es-MX', { timeZone: TIME_ZONE, dateStyle: 'medium', timeStyle: 'short' });
const date = new Intl.DateTimeFormat('es-MX', { timeZone: TIME_ZONE, dateStyle: 'medium' });
const local = new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE, dateStyle: 'short', timeStyle: 'short' });

export const DAY_NAMES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

/** Hora de la Ciudad de México con el formato de un campo datetime-local. */
export function localInput(instant: Date): string {
  return local.format(instant).replace(' ', 'T');
}

export function describeSchedule(pass: Pass): string {
  if (pass.kind === 'temporary') {
    return `Del ${dateTime.format(new Date(pass.validFrom))} al ${dateTime.format(new Date(pass.validUntil))}`;
  }
  const days = pass.weekdays!.map((d) => DAY_NAMES[d - 1]).join(', ');
  // validUntil es la medianoche siguiente al último día.
  const last = new Date(new Date(pass.validUntil).getTime() - 1);
  return `${days} de ${pass.dailyStart} a ${pass.dailyEnd}, del ${date.format(new Date(pass.validFrom))} al ${date.format(last)}`;
}
