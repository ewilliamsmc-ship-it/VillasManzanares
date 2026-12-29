import { z } from 'zod';

z.config(z.locales.es());

export const TIME_ZONE = 'America/Mexico_City';

export type Role = 'admin' | 'resident' | 'guard';
export type PassKind = 'temporary' | 'recurring';
export type PassStatus = 'active' | 'upcoming' | 'expired' | 'revoked';
export type Direction = 'entry' | 'exit';
export type AccessResult =
  | 'granted'
  | 'not_yet_valid'
  | 'expired'
  | 'revoked'
  | 'outside_schedule'
  | 'unknown_code';

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Escribe tu correo o teléfono').max(120),
  password: z.string().min(1, 'Escribe tu contraseña').max(200),
});

const localDateTime = z.iso.datetime({ local: true, precision: -1, error: 'Fecha y hora inválidas' })
  // Sin zona ni segundos: el servidor la interpreta como hora local.
  .length(16, 'Fecha y hora inválidas');
const localDate = z.iso.date('Fecha inválida');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida');
const passBase = {
  houseId: z.uuid(),
  visitorName: z.string().trim().min(2, 'Escribe el nombre del visitante').max(80),
  visitorPlate: z.string().trim().max(15).optional(),
};

/** Las fechas y horas se interpretan en America/Mexico_City. */
export const createPassSchema = z.discriminatedUnion('kind', [
  z
    .object({ ...passBase, kind: z.literal('temporary'), validFrom: localDateTime, validUntil: localDateTime })
    .refine((p) => p.validUntil > p.validFrom, {
      message: 'La expiración debe ser posterior al inicio',
      path: ['validUntil'],
    }),
  z
    .object({
      ...passBase,
      kind: z.literal('recurring'),
      fromDate: localDate,
      untilDate: localDate,
      weekdays: z.array(z.number().int().min(1).max(7)).min(1, 'Elige al menos un día').max(7),
      dailyStart: time,
      dailyEnd: time,
    })
    .refine((p) => p.untilDate >= p.fromDate, {
      message: 'La fecha final no puede ser anterior a la inicial',
      path: ['untilDate'],
    })
    .refine((p) => p.dailyEnd > p.dailyStart, {
      message: 'La hora final debe ser posterior a la inicial',
      path: ['dailyEnd'],
    }),
]);

export const validateCodeSchema = z.object({ code: z.string().trim().min(1).max(64) });
export const registerAccessSchema = z.object({ passId: z.uuid(), direction: z.enum(['entry', 'exit']) });

export type LoginRequest = z.infer<typeof loginSchema>;
export type CreatePassRequest = z.infer<typeof createPassSchema>;

export interface House { id: string; label: string }
export interface SessionUser { id: string; fullName: string; role: Role; houses: House[] }
export interface LoginResponse { token: string; user: SessionUser }

export interface Pass {
  id: string;
  houseId: string;
  houseLabel: string;
  visitorName: string;
  visitorPlate: string | null;
  kind: PassKind;
  validFrom: string;
  validUntil: string;
  weekdays: number[] | null;
  dailyStart: string | null;
  dailyEnd: string | null;
  status: PassStatus;
}
export interface PassCode { code: string }

export interface ValidationResponse {
  result: AccessResult;
  pass: Pass | null;
  hasOpenEntry: boolean;
}
export interface RegisterResponse extends ValidationResponse {
  registered: boolean;
}
