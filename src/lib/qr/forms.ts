/**
 * Server-side checks for what people send through public QR forms. Pure (zod,
 * no Firebase), so it is unit-tested directly. The browser form uses the same
 * limits through HTML attributes, but only these checks count.
 */
import { z } from 'zod';
import { countries } from '@/lib/countries';
import { phoneKey } from '@/lib/phone';
import { QR_LIMITS, UNIT_ELSEWHERE, categoriesFor } from '@/lib/qr/shared';
import type { PropertyUnit } from '@/lib/types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Random keys from the browser (idempotency) use the same shape as tokens. */
const KEY_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

export const FORM_MESSAGES = {
  name: 'Enter your full name.',
  phone: 'Enter a phone number we can reach you on.',
  email: 'Enter a valid email address, or leave it blank.',
  moveInDate: 'Choose a move-in date from today onwards.',
  occupants: `Enter how many people will live there (1 to ${QR_LIMITS.maxOccupants}).`,
  consent: 'Tick the box to agree, so your application can be sent.',
  adult: 'You need to be 18 or older to apply.',
  tooLong: 'This is too long.',
} as const;

export type FormField = keyof typeof FORM_MESSAGES;

/** Today's date in Lusaka as YYYY-MM-DD. */
export function lusakaDate(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });
}

/**
 * One international number from the country picked and what was typed. A
 * number typed with + or 00 keeps its own country code.
 */
export function composePhone(countryCode: string, typed: string): string {
  const raw = typed.trim();
  if (/^(\+|00)/.test(raw)) return phoneKey(raw);
  const country = countries.find((entry) => entry.code === countryCode) ?? countries[0];
  const digits = raw.replace(/[^\d]/g, '').replace(/^0+/, '');
  if (digits.length < 6) return '';
  return phoneKey(`${country.dial_code}${digits}`);
}

const text = (max: number) => z.string().trim().max(max, FORM_MESSAGES.tooLong);

function dateInRange(value: string, now: Date): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value) return false;
  const today = new Date(`${lusakaDate(now)}T00:00:00Z`).getTime();
  return day.getTime() >= today && day.getTime() <= today + 2 * 365 * DAY_MS;
}

export function applicationSchema(now = new Date()) {
  return z.object({
    token: z.string(),
    idempotencyKey: z.string().regex(KEY_PATTERN),
    turnstileToken: z.string().max(2048).default(''),
    /** Hidden from people; anything typed here came from a bot. */
    hp: z.string().max(200).default(''),
    name: text(QR_LIMITS.name).min(2, FORM_MESSAGES.name),
    country: z.string().max(4).default('ZM'),
    phone: z.string().max(QR_LIMITS.phone, FORM_MESSAGES.tooLong),
    email: text(QR_LIMITS.email)
      .refine((value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), FORM_MESSAGES.email)
      .default(''),
    desiredUnit: text(QR_LIMITS.desiredUnit).default(''),
    moveInDate: z.string().refine((value) => dateInRange(value, now), FORM_MESSAGES.moveInDate),
    occupants: z.coerce
      .number({ invalid_type_error: FORM_MESSAGES.occupants })
      .int(FORM_MESSAGES.occupants)
      .min(1, FORM_MESSAGES.occupants)
      .max(QR_LIMITS.maxOccupants, FORM_MESSAGES.occupants),
    message: text(QR_LIMITS.message).default(''),
    consent: z.literal(true, { errorMap: () => ({ message: FORM_MESSAGES.consent }) }),
    adult: z.literal(true, { errorMap: () => ({ message: FORM_MESSAGES.adult }) }),
  });
}

export type ApplicationInput = z.infer<ReturnType<typeof applicationSchema>> & { phoneKey: string };

export type ParseResult<T> = { ok: true; value: T } | { ok: false; fields: Partial<Record<string, string>> };

/** Checks an application. Unknown keys (such as an ownerUid or propertyId) are dropped. */
export function parseApplication(body: unknown, now = new Date()): ParseResult<ApplicationInput> {
  const parsed = applicationSchema(now).safeParse(body);
  const fields: Partial<Record<string, string>> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? 'form');
      fields[field] ??= issue.message;
    }
  }
  const phone = parsed.success ? composePhone(parsed.data.country, parsed.data.phone) : '';
  if (parsed.success && !phone) fields.phone = FORM_MESSAGES.phone;
  if (!parsed.success || !phone) return { ok: false, fields };
  return { ok: true, value: { ...parsed.data, phoneKey: phone } };
}



export const REPORT_MESSAGES = {
  kind: 'Choose maintenance or complaint.',
  category: 'Choose what the problem is about.',
  urgency: 'Choose how urgent it is.',
  unit: 'Choose where the problem is.',
  description: 'Describe the problem in a few words.',
} as const;

export function reportSchema() {
  return z
    .object({
      token: z.string(),
      idempotencyKey: z.string().regex(KEY_PATTERN),
      turnstileToken: z.string().max(2048).default(''),
      hp: z.string().max(200).default(''),
      kind: z.enum(['maintenance', 'complaint'], { errorMap: () => ({ message: REPORT_MESSAGES.kind }) }),
      category: z.string().max(60),
      urgency: z.enum(['emergency', 'high', 'normal'], { errorMap: () => ({ message: REPORT_MESSAGES.urgency }) }),
      /** A named unit's ID, or UNIT_ELSEWHERE for a shared area or the grounds. */
      unitId: z.string().max(64).default(''),
      /** Typed by the reporter when the property's units have no names. */
      unit: text(QR_LIMITS.unit).default(''),
      description: text(QR_LIMITS.description).min(5, REPORT_MESSAGES.description),
      name: text(QR_LIMITS.name).min(2, FORM_MESSAGES.name),
      country: z.string().max(4).default('ZM'),
      phone: z.string().max(QR_LIMITS.phone, FORM_MESSAGES.tooLong),
      consent: z.literal(true, { errorMap: () => ({ message: FORM_MESSAGES.consent }) }),
      adult: z.literal(true, { errorMap: () => ({ message: FORM_MESSAGES.adult }) }),
    })
    .superRefine((value, ctx) => {
      if (!categoriesFor(value.kind).includes(value.category)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['category'], message: REPORT_MESSAGES.category });
      }
    });
}

export type ReportInput = z.infer<ReturnType<typeof reportSchema>> & { phoneKey: string };

/** Checks a report. Unknown keys are dropped, and the category must belong to the kind chosen. */
export function parseReport(body: unknown): ParseResult<ReportInput> {
  const parsed = reportSchema().safeParse(body);
  const fields: Partial<Record<string, string>> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? 'form');
      fields[field] ??= issue.message;
    }
  }
  const phone = parsed.success ? composePhone(parsed.data.country, parsed.data.phone) : '';
  if (parsed.success && !phone) fields.phone = FORM_MESSAGES.phone;
  if (!parsed.success || !phone) return { ok: false, fields };
  return { ok: true, value: { ...parsed.data, phoneKey: phone } };
}

/**
 * The unit a report is about. With named units the reporter picks one by ID,
 * or UNIT_ELSEWHERE, and the label comes from the property, never from the
 * form. Without named units the typed text is kept. Null when nothing was
 * picked, or the ID is not one of the property's units (for example after the
 * units were changed while the form was open).
 */
export function reportUnit(units: PropertyUnit[] | null, input: Pick<ReportInput, 'unitId' | 'unit'>): { unitId?: string; unit: string } | null {
  if (!units) return { unit: input.unit };
  if (input.unitId === UNIT_ELSEWHERE) return { unit: '' };
  const match = units.find((entry) => entry.id === input.unitId);
  return match ? { unitId: match.id, unit: match.label } : null;
}
