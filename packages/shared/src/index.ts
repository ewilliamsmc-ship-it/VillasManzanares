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

/** Los teléfonos se guardan y comparan sin espacios, guiones ni paréntesis. */
export function normalizeIdentifier(value: string): string {
  const text = value.trim();
  return text.includes('@') ? text.toLowerCase() : text.replace(/[\s()-]/g, '');
}

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), schema.optional());
const locationPart = (name: string) =>
  z.string().trim().toUpperCase().min(1, `Escribe el ${name}`).max(10, `El ${name} es demasiado largo`);

const contactFields = {
  email: optional(z.string().trim().toLowerCase().pipe(z.email('Correo inválido'))),
  phone: optional(
    z.string().transform(normalizeIdentifier).pipe(z.string().regex(/^\+?\d{10,15}$/, 'El teléfono debe tener al menos 10 dígitos')),
  ),
};
const newPasswordSchema = z.string().min(8, 'La contraseña necesita 8 caracteres o más').max(200);

const residentFields = z.object({
  fullName: z.string().trim().min(3, 'Escribe el nombre completo').max(80),
  building: locationPart('edificio'),
  apartment: locationPart('departamento'),
  relationship: z.enum(['owner', 'tenant', 'family']),
  ...contactFields,
});
const hasContact = (r: { email?: string; phone?: string }) => Boolean(r.email || r.phone);
const contactError = { message: 'Escribe un teléfono o un correo', path: ['phone'] };

export const updateResidentSchema = residentFields.refine(hasContact, contactError);
export const createResidentSchema = residentFields
  .extend({ password: newPasswordSchema })
  .refine(hasContact, contactError);

export type Relationship = 'owner' | 'tenant' | 'family';
export type CreateResidentRequest = z.input<typeof createResidentSchema>;

export interface Resident {
  id: string;
  fullName: string;
  building: string | null;
  apartment: string | null;
  relationship: Relationship | null;
  email: string | null;
  phone: string | null;
  isActive: boolean;
}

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

export type Frequency = 'weekly' | 'biweekly' | 'monthly';
export type ChargeStatus = 'pending' | 'in_review' | 'paid' | 'cancelled';

export const feeSchema = z.object({
  amount: z
    .number('Escribe el monto')
    .positive('El monto debe ser mayor que cero')
    .max(100_000, 'El monto es demasiado grande')
    .multipleOf(0.01, 'El monto admite dos decimales'),
  frequency: z.enum(['weekly', 'biweekly', 'monthly']),
  startsOn: z.iso.date('Elige la fecha de inicio'),
});
export const extraFeeSchema = z.object({
  name: z.string().trim().min(3, 'Escribe el nombre de la cuota').max(60),
  amount: feeSchema.shape.amount,
  dueDate: z.iso.date('Elige la fecha límite'),
});
export type ExtraFeeRequest = z.infer<typeof extraFeeSchema>;
export interface ExtraFee extends ExtraFeeRequest {
  id: string;
  cancelled: boolean;
  /** Departamentos a los que se cargó, cuántos ya pagaron y cuántos faltan. */
  houses: number;
  paid: number;
  pending: number;
}
/** Deuda de antes de que el departamento se registrara en la aplicación. */
export const previousDebtSchema = z.object({
  amount: feeSchema.shape.amount,
  date: z.iso.date('Elige la fecha del adeudo'),
});
export const submitPaymentSchema = z
  .object({
    houseId: z.uuid(),
    chargeIds: z.array(z.uuid()).max(120),
    /** Periodos por adelantado, después de todo lo que se debe. Solo caseta y mesa directiva. */
    advance: z.number().int().min(0).max(12).default(0),
    /** Con adelantos: el primer periodo adelantado y el total que vio quien cobra. */
    advanceFrom: z.iso.date().optional(),
    total: z.number().positive().optional(),
    /** Se repite al reintentar el mismo cobro, para no registrarlo dos veces. */
    requestId: z.uuid().optional(),
    /** Foto JPEG en base64. Si viene, el pago es una transferencia. */
    receipt: z.string().min(1).optional(),
  })
  .refine((data) => data.chargeIds.length + data.advance > 0, { message: 'Elige qué periodos se pagan' })
  .refine((data) => !data.advance || (data.advanceFrom && data.total && data.requestId), {
    message: 'Faltan datos del adelanto. Actualiza la aplicación',
  });
export type SubmitPayment = z.input<typeof submitPaymentSchema>;
export interface UpcomingPeriod {
  periodStart: string;
  periodEnd: string;
  amount: number;
}
export const rejectPaymentSchema = z.object({ reason: z.string().trim().min(3, 'Escribe el motivo').max(200) });

export type FeeRequest = z.infer<typeof feeSchema>;
export interface Fee extends FeeRequest {
  /** Periodicidad e inicio ya no se pueden cambiar porque hay cargos. */
  locked: boolean;
}
export interface Charge {
  id: string;
  houseId: string;
  houseLabel: string;
  periodStart: string;
  periodEnd: string;
  amount: number;
  status: ChargeStatus;
  overdue: boolean;
  /** Adeudo anterior capturado a mano; inicio y fin son la misma fecha. */
  previous: boolean;
  /** Nombre de la cuota extraordinaria; nulo en lo demás. */
  concept: string | null;
}
export interface HouseBalance {
  id: string;
  label: string;
  residents: string | null;
  pendingCount: number;
  pendingTotal: number;
  overdueCount: number;
  overdueTotal: number;
  inReviewCount: number;
}
export interface Payment {
  id: string;
  houseLabel: string;
  amount: number;
  /** Periodos sin contar las cuotas extraordinarias; fechas nulas si no hay ninguno. */
  periods: number;
  firstPeriod: string | null;
  lastPeriod: string | null;
  extras: string | null;
  submittedAt: string;
  method: PaymentMethod;
}
export type PaymentMethod = 'cash' | 'transfer';
/** Una transferencia vista por el vecino. */
export interface MyPayment {
  id: string;
  houseLabel: string;
  amount: number;
  status: 'submitted' | 'approved' | 'rejected';
  rejectionReason: string | null;
  submittedAt: string;
}

export const createStaffSchema = z
  .object({
    fullName: z.string().trim().min(3, 'Escribe el nombre completo').max(80),
    role: z.enum(['admin', 'guard']),
    ...contactFields,
    password: newPasswordSchema,
  })
  .refine(hasContact, contactError);
export const resetPasswordSchema = z.object({ password: newPasswordSchema });
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Escribe tu contraseña actual').max(200),
  newPassword: newPasswordSchema,
});

export type CreateStaffRequest = z.input<typeof createStaffSchema>;
export interface Staff {
  id: string;
  fullName: string;
  role: 'admin' | 'guard';
  email: string | null;
  phone: string | null;
  isActive: boolean;
}

export const EXPENSE_CATEGORIES = ['Vigilancia', 'Mantenimiento', 'Servicios', 'Limpieza', 'Administración', 'Otros'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const openingSchema = z.object({
  amount: z
    .number('Escribe el saldo')
    .min(0, 'El saldo no puede ser negativo')
    .max(10_000_000, 'El monto es demasiado grande')
    .multipleOf(0.01, 'El monto admite dos decimales'),
  /** El mes que mostraba la pantalla. */
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mes inválido'),
});
export const expenseSchema = z.object({
  concept: z.string().trim().min(3, 'Escribe en qué se gastó').max(120),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z
    .number('Escribe el monto')
    .positive('El monto debe ser mayor que cero')
    .max(1_000_000, 'El monto es demasiado grande')
    .multipleOf(0.01, 'El monto admite dos decimales'),
  date: z.iso.date('Elige la fecha'),
  /** Foto JPEG en base64. */
  receipt: z.string().min(1, 'Agrega la foto del comprobante'),
});
export const cancelExpenseSchema = rejectPaymentSchema;
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mes inválido');

export type OpeningRequest = z.infer<typeof openingSchema>;
export type ExpenseRequest = z.infer<typeof expenseSchema>;
export interface Expense {
  id: string;
  concept: string;
  category: string;
  amount: number;
  date: string;
  /** Si tiene motivo, el egreso está cancelado y no cuenta en el saldo. */
  cancelReason: string | null;
}
export interface CashBalance {
  amount: number;
  date: string;
}
export interface CashReport {
  month: string;
  /** El primer saldo capturado: antes de él no se registran movimientos. */
  opening: CashBalance | null;
  /** El dinero contado al empezar este mes, si se capturó; `calculated` es lo que daban los movimientos. */
  captured: (CashBalance & { calculated: number | null }) | null;
  /** Nulos si no hay saldo capturado o el mes es anterior al primero. */
  balanceStart: number | null;
  balanceEnd: number | null;
  incomeTotal: number;
  expenseTotal: number;
  /** Ingresos agrupados: el reporte no dice quién pagó. */
  income: { category: string; count: number; total: number }[];
  expenses: Expense[];
}

/** El último dígito de una CLABE verifica los otros 17. */
function validClabe(clabe: string): boolean {
  const sum = [...clabe.slice(0, 17)].reduce((total, digit, i) => total + ((Number(digit) * [3, 7, 1][i % 3]) % 10), 0);
  return (10 - (sum % 10)) % 10 === Number(clabe[17]);
}
export const bankAccountSchema = z.object({
  bank: z.string().trim().min(2, 'Escribe el banco').max(60),
  holder: z.string().trim().min(3, 'Escribe el titular').max(120),
  clabe: z
    .string()
    .transform((value) => value.replace(/\s/g, ''))
    .pipe(z.string().regex(/^\d{18}$/, 'La CLABE tiene 18 dígitos').refine(validClabe, 'Revisa la CLABE: algún dígito está mal')),
});
export type BankAccount = z.infer<typeof bankAccountSchema> & {
  /** Último cambio; solo se envía al administrador. */
  updatedAt?: string;
  updatedBy?: string;
};
