import { TIME_ZONE, type AccessResult, type PassKind, type PassStatus } from '@vm/shared';

export interface PassRules {
  kind: PassKind;
  validFrom: Date;
  validUntil: Date;
  weekdays: number[] | null;
  dailyStart: string | null;
  dailyEnd: string | null;
  revokedAt: Date | null;
  /** La casa o quien creó el pase ya no están activos. */
  suspended?: boolean;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const clock = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** La vigencia incluye el inicio y excluye el fin. */
export function evaluate(pass: PassRules, now: Date): Exclude<AccessResult, 'unknown_code'> {
  if (pass.revokedAt || pass.suspended) return 'revoked';
  if (now < pass.validFrom) return 'not_yet_valid';
  if (now >= pass.validUntil) return 'expired';
  if (pass.kind === 'recurring') {
    const parts = Object.fromEntries(clock.formatToParts(now).map((p) => [p.type, p.value]));
    const weekday = WEEKDAYS.indexOf(parts['weekday']) + 1;
    const time = `${parts['hour']}:${parts['minute']}`;
    if (!pass.weekdays!.includes(weekday) || time < pass.dailyStart! || time >= pass.dailyEnd!) {
      return 'outside_schedule';
    }
  }
  return 'granted';
}

export function statusOf(pass: PassRules, now: Date): PassStatus {
  const result = evaluate(pass, now);
  if (result === 'revoked' || result === 'expired') return result;
  return result === 'not_yet_valid' ? 'upcoming' : 'active';
}
