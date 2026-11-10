/**
 * How many units an account may hold. Pure, so the billing summary, the
 * browser and the tests agree.
 *
 * A paid account may hold the units it paid for; to add more, the landlord
 * pays for them first (on /billing, which can cover more units than the
 * account has). Trials and owner accounts have no limit, because a trial pays
 * for every unit when it converts. Accounts that already hold more than they
 * paid for keep them, but cannot add more, and cannot send messages until they
 * update their plan (reserveUsage in usage.ts).
 */
import type { UserProfile } from '@/lib/types';

type AccountFields = Partial<Pick<UserProfile, 'role' | 'subscription_status'>>;

/** The most units this account may hold, or null for no limit. */
export function unitLimitFor(profile: AccountFields | undefined, paidUnits: number | null | undefined): number | null {
  if (profile?.role === 'ADMIN') return null;
  if (profile?.subscription_status !== 'ACTIVE') return null;
  return Number.isInteger(paidUnits) && (paidUnits as number) > 0 ? (paidUnits as number) : null;
}

/** Adds up units the way billing does: whole, positive counts only. */
export function countUnits(properties: { units?: unknown }[]): number {
  return properties.reduce<number>((total, property) => {
    const units = Number(property.units);
    return Number.isInteger(units) && units > 0 ? total + units : total;
  }, 0);
}

export type UnitCheck = { ok: true } | { ok: false; limit: number; current: number; needed: number };

/** Whether `adding` more units fits. `needed` is the plan size that would make room. */
export function checkUnitsFit(limit: number | null, current: number, adding: number): UnitCheck {
  if (limit === null || adding <= 0 || current + adding <= limit) return { ok: true };
  return { ok: false, limit, current, needed: current + adding };
}
