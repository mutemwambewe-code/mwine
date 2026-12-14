import {
  PLAN_FEATURES,
  fromNgwee,
  quotePlan,
  toNgwee,
  type BillingCycle,
  type PlanFeature,
  type PlanSelection,
  type PlanTier,
} from '@/lib/pricing';
import { SUBSCRIPTION_GRACE_DAYS } from '@/lib/subscription-access';

/**
 * Central subscription, proration, downgrade, and rent-proration engine.
 *
 * All money amounts are computed strictly in whole ngwee (integers) so rounding
 * never drifts across invoices, billing pages, webhooks, and reports.
 */

export const MONTHLY_PERIOD_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Adds exactly one calendar year in UTC, handling leap years cleanly:
 * 2028-02-29 + 1 year -> 2029-02-28; 2027-03-01 + 1 year -> 2028-03-01.
 */
export function addOneCalendarYear(date: Date): Date {
  const year = date.getUTCFullYear() + 1;
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);
  return new Date(
    Date.UTC(
      year,
      month,
      clampedDay,
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds()
    )
  );
}

export function addPeriod(base: Date, cycle: BillingCycle): Date {
  if (cycle === 'yearly') return addOneCalendarYear(base);
  return new Date(base.getTime() + MONTHLY_PERIOD_DAYS * DAY_MS);
}

export type PeriodCalculationInput = {
  cycle: BillingCycle;
  now: Date;
  subscriptionStatus?: string | null;
  currentPeriodEnd?: string | null;
  trialEndDate?: string | null;
};

export type PeriodCalculationResult = {
  periodStart: Date;
  periodEnd: Date;
  carriedOverMs: number;
  carriedOverSource: 'trial' | 'paid' | 'none';
};

/**
 * Computes the exact start and end timestamps for a newly confirmed payment:
 *
 * - Active paid renewal before current_period_end: starts from current_period_end (no paid days lost).
 * - Paying during an active trial with > 1 day left: remaining trial time carries over on top of the paid period.
 * - Paying on the last day of the trial (<= 24h left): starts from `now` with no carryover.
 * - Paying after trial/period end (including during the 3-day grace period): starts from `now`.
 * - Yearly plans run for an exact calendar year from the base date (leap-year accurate).
 */
export function calculateNextPeriod(input: PeriodCalculationInput): PeriodCalculationResult {
  const { cycle, now, subscriptionStatus, currentPeriodEnd, trialEndDate } = input;
  const nowMs = now.getTime();

  // 1. Active paid subscription renewing early: preserve every remaining paid millisecond.
  if (currentPeriodEnd) {
    const paidEnd = new Date(currentPeriodEnd);
    if (!Number.isNaN(paidEnd.getTime()) && paidEnd.getTime() > nowMs) {
      return {
        periodStart: now,
        periodEnd: addPeriod(paidEnd, cycle),
        carriedOverMs: paidEnd.getTime() - nowMs,
        carriedOverSource: 'paid',
      };
    }
  }

  // 2. Active trial paying early: carry over remaining trial time unless on the last day (<= 24h left).
  if (subscriptionStatus === 'TRIAL' && trialEndDate) {
    const trialEnd = new Date(trialEndDate);
    if (!Number.isNaN(trialEnd.getTime())) {
      const remainingMs = trialEnd.getTime() - nowMs;
      if (remainingMs > DAY_MS) {
        return {
          periodStart: now,
          periodEnd: addPeriod(trialEnd, cycle),
          carriedOverMs: remainingMs,
          carriedOverSource: 'trial',
        };
      }
    }
  }

  // 3. Last day of trial, grace period, lapsed account, or fresh activation: starts from payment time.
  return {
    periodStart: now,
    periodEnd: addPeriod(now, cycle),
    carriedOverMs: 0,
    carriedOverSource: 'none',
  };
}

export type ProrationInput = {
  currentPlan: PlanSelection;
  targetPlan: PlanSelection;
  periodStart: Date;
  periodEnd: Date;
  now: Date;
};

export type ProrationResult = {
  remainingDays: number;
  totalDays: number;
  fullDifferenceNgwee: number;
  /** Exact amount due now in whole ngwee, rounded down in the user's favour. */
  proratedDueNgwee: number;
  proratedDue: number;
};

/**
 * Computes mid-period upgrade proration in integer ngwee, rounded in the
 * user's favour (floor to nearest ngwee) using exact remaining whole days.
 */
export function calculateProratedUpgrade(input: ProrationInput): ProrationResult {
  const { currentPlan, targetPlan, periodStart, periodEnd, now } = input;
  const totalMs = Math.max(DAY_MS, periodEnd.getTime() - periodStart.getTime());
  const remainingMs = Math.max(0, periodEnd.getTime() - now.getTime());

  const totalDays = Math.max(1, Math.round(totalMs / DAY_MS));
  const remainingDays = Math.min(totalDays, Math.floor(remainingMs / DAY_MS));

  const currentNgwee = quotePlan(currentPlan).amountDueNgwee;
  const targetNgwee = quotePlan(targetPlan).amountDueNgwee;
  const fullDifferenceNgwee = Math.max(0, targetNgwee - currentNgwee);

  if (fullDifferenceNgwee === 0 || remainingDays === 0) {
    return {
      remainingDays,
      totalDays,
      fullDifferenceNgwee,
      proratedDueNgwee: 0,
      proratedDue: 0,
    };
  }

  // Integer arithmetic rounded down in the customer's favour to the nearest ngwee.
  const proratedDueNgwee = Math.floor((fullDifferenceNgwee * remainingDays) / totalDays);

  return {
    remainingDays,
    totalDays,
    fullDifferenceNgwee,
    proratedDueNgwee,
    proratedDue: fromNgwee(proratedDueNgwee),
  };
}

const TIER_RANK: Record<PlanTier, number> = { basic: 0, pro: 1, portfolio: 2 };

export type PlanChangeDecision =
  | {
      kind: 'blocked';
      reason: string;
      unitsToRemove: number;
    }
  | {
      kind: 'upgrade';
      effectiveAt: Date;
      proratedDueNgwee: number;
      proratedDue: number;
    }
  | {
      kind: 'downgrade';
      effectiveAt: Date;
      lostFeatures: PlanFeature[];
    }
  | {
      kind: 'unchanged';
    };

/**
 * Evaluates a mid-period plan change:
 * - Refuses any change whose unit cap is lower than the account's actual units.
 * - Upgrades apply immediately with prorated ngwee difference.
 * - Downgrades schedule for the next billing date and list features that will stop.
 */
export function evaluatePlanChange(input: {
  currentPlan: PlanSelection;
  targetPlan: PlanSelection;
  actualUnits: number;
  periodStart: Date;
  periodEnd: Date;
  now: Date;
}): PlanChangeDecision {
  const { currentPlan, targetPlan, actualUnits, periodStart, periodEnd, now } = input;

  if (targetPlan.units < actualUnits) {
    const unitsToRemove = actualUnits - targetPlan.units;
    return {
      kind: 'blocked',
      unitsToRemove,
      reason: `Remove ${unitsToRemove} ${unitsToRemove === 1 ? 'unit' : 'units'} first before switching to a ${targetPlan.units}-unit plan.`,
    };
  }

  const currentNgwee = quotePlan(currentPlan).amountDueNgwee;
  const targetNgwee = quotePlan(targetPlan).amountDueNgwee;

  if (
    currentPlan.tier === targetPlan.tier &&
    currentPlan.units === targetPlan.units &&
    currentPlan.sms === targetPlan.sms &&
    currentPlan.email === targetPlan.email &&
    currentPlan.cycle === targetPlan.cycle
  ) {
    return { kind: 'unchanged' };
  }

  const isLowerTier = TIER_RANK[targetPlan.tier] < TIER_RANK[currentPlan.tier];
  const isLowerCost = targetNgwee < currentNgwee;

  if (isLowerTier || isLowerCost) {
    const lostFeatures = (Object.keys(PLAN_FEATURES) as PlanFeature[]).filter((feature) => {
      const allowed = PLAN_FEATURES[feature] as readonly string[];
      return allowed.includes(currentPlan.tier) && !allowed.includes(targetPlan.tier);
    });
    return {
      kind: 'downgrade',
      effectiveAt: periodEnd > now ? periodEnd : now,
      lostFeatures,
    };
  }

  const proration = calculateProratedUpgrade({ currentPlan, targetPlan, periodStart, periodEnd, now });
  return {
    kind: 'upgrade',
    effectiveAt: now,
    proratedDueNgwee: proration.proratedDueNgwee,
    proratedDue: proration.proratedDue,
  };
}

/**
 * Prorates a tenant's first month's rent when moving in mid-month.
 * Counts inclusive days remaining in that calendar month (28/29/30/31) and
 * rounds down in the tenant's favour to the nearest ngwee.
 */
export function calculateProratedFirstRent(monthlyRentKwacha: number, moveInDate: Date): {
  daysCharged: number;
  daysInMonth: number;
  amountNgwee: number;
  amount: number;
} {
  const year = moveInDate.getUTCFullYear();
  const month = moveInDate.getUTCMonth();
  const day = moveInDate.getUTCDate();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const daysCharged = Math.max(1, daysInMonth - day + 1);
  const monthlyNgwee = Math.max(0, toNgwee(monthlyRentKwacha));
  const amountNgwee = Math.floor((monthlyNgwee * daysCharged) / daysInMonth);
  return {
    daysCharged,
    daysInMonth,
    amountNgwee,
    amount: fromNgwee(amountNgwee),
  };
}

/**
 * Applies partial payments and overpayments against total rent due in whole ngwee.
 * Positive `arrearsNgwee` is still owed; positive `creditNgwee` carries forward.
 */
export function allocateTenantPayments(totalDueKwacha: number, paymentsKwacha: number[]): {
  totalDueNgwee: number;
  totalPaidNgwee: number;
  arrearsNgwee: number;
  creditNgwee: number;
  arrears: number;
  credit: number;
} {
  const totalDueNgwee = Math.max(0, toNgwee(totalDueKwacha));
  const totalPaidNgwee = paymentsKwacha.reduce((sum, amt) => sum + Math.max(0, toNgwee(amt)), 0);
  const diff = totalDueNgwee - totalPaidNgwee;
  const arrearsNgwee = Math.max(0, diff);
  const creditNgwee = Math.max(0, -diff);
  return {
    totalDueNgwee,
    totalPaidNgwee,
    arrearsNgwee,
    creditNgwee,
    arrears: fromNgwee(arrearsNgwee),
    credit: fromNgwee(creditNgwee),
  };
}

export type AccountLifecycleMode = 'admin' | 'trial' | 'active' | 'grace' | 'limited';

/**
 * Classifies an account into Mwine's lifecycle stages:
 * trial -> 3-day grace -> limited view-and-add mode (or active when paid).
 */
export function accountLifecycleMode(
  profile: {
    role?: string | null;
    subscription_status?: string | null;
    trial_end_date?: string | null;
    current_period_end?: string | null;
  } | null | undefined,
  now = new Date()
): AccountLifecycleMode {
  if (!profile) return 'limited';
  if (profile.role === 'ADMIN') return 'admin';

  const nowMs = now.getTime();
  const graceMs = SUBSCRIPTION_GRACE_DAYS * DAY_MS;

  if (profile.subscription_status === 'ACTIVE') {
    if (!profile.current_period_end) return 'active';
    const end = new Date(profile.current_period_end).getTime();
    if (Number.isNaN(end)) return 'limited';
    if (nowMs <= end) return 'active';
    if (nowMs <= end + graceMs) return 'grace';
    return 'limited';
  }

  if (profile.subscription_status === 'TRIAL' && profile.trial_end_date) {
    const end = new Date(profile.trial_end_date).getTime();
    if (Number.isNaN(end)) return 'limited';
    if (nowMs <= end) return 'trial';
    if (nowMs <= end + graceMs) return 'grace';
    return 'limited';
  }

  return 'limited';
}
