import { describe, expect, test } from 'bun:test';
import {
  accountLifecycleMode,
  addOneCalendarYear,
  allocateTenantPayments,
  calculateNextPeriod,
  calculateProratedFirstRent,
  calculateProratedUpgrade,
  evaluatePlanChange,
} from '@/lib/billing-engine';
import { parsePlan, planIncludes, quoteMixedPortfolio, quotePlan, toNgwee, type PlanSelection } from '@/lib/pricing';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('subscription period calculations', () => {
  test('free trial carryover adds remaining trial days (>1 day) onto a 30-day plan', () => {
    const now = new Date('2026-11-08T10:00:00.000Z');
    const trialEnd = new Date('2026-11-14T10:00:00.000Z'); // 6 days left
    const result = calculateNextPeriod({
      cycle: 'monthly',
      now,
      subscriptionStatus: 'TRIAL',
      trialEndDate: trialEnd.toISOString(),
    });
    expect(result.carriedOverSource).toBe('trial');
    expect(Math.round((result.periodEnd.getTime() - now.getTime()) / DAY_MS)).toBe(36);
  });

  test('free trial carryover adds remaining trial days onto a yearly plan', () => {
    const now = new Date('2026-11-08T10:00:00.000Z');
    const trialEnd = new Date('2026-11-14T10:00:00.000Z'); // 6 days left
    const result = calculateNextPeriod({
      cycle: 'yearly',
      now,
      subscriptionStatus: 'TRIAL',
      trialEndDate: trialEnd.toISOString(),
    });
    expect(result.carriedOverSource).toBe('trial');
    expect(result.periodEnd.toISOString()).toBe('2027-11-14T10:00:00.000Z');
  });

  test('paying on the last day of the trial starts from now with nothing carried over', () => {
    const now = new Date('2026-11-14T00:00:00.000Z');
    const trialEnd = new Date('2026-11-14T12:00:00.000Z'); // 12 hours left (last day)
    const result = calculateNextPeriod({
      cycle: 'monthly',
      now,
      subscriptionStatus: 'TRIAL',
      trialEndDate: trialEnd.toISOString(),
    });
    expect(result.carriedOverSource).toBe('none');
    expect(result.carriedOverMs).toBe(0);
    expect(Math.round((result.periodEnd.getTime() - now.getTime()) / DAY_MS)).toBe(30);
  });

  test('paying during the 3-day grace period after trial ends starts from payment time, not trial end', () => {
    const trialEnd = new Date('2026-11-14T10:00:00.000Z');
    const now = new Date('2026-11-16T10:00:00.000Z'); // 2 days into grace period
    const result = calculateNextPeriod({
      cycle: 'monthly',
      now,
      subscriptionStatus: 'TRIAL',
      trialEndDate: trialEnd.toISOString(),
    });
    expect(result.carriedOverSource).toBe('none');
    expect(result.periodEnd.toISOString()).toBe(new Date(now.getTime() + 30 * DAY_MS).toISOString());
  });

  test('early renewal adds the new period onto current_period_end so no paid days are lost', () => {
    const now = new Date('2026-11-20T09:00:00.000Z');
    const currentEnd = new Date('2026-11-30T09:00:00.000Z'); // 10 days left
    const result = calculateNextPeriod({
      cycle: 'monthly',
      now,
      subscriptionStatus: 'ACTIVE',
      currentPeriodEnd: currentEnd.toISOString(),
    });
    expect(result.carriedOverSource).toBe('paid');
    expect(Math.round((result.periodEnd.getTime() - now.getTime()) / DAY_MS)).toBe(40);
  });

  test('lapsed renewal starts from payment time', () => {
    const now = new Date('2026-12-05T09:00:00.000Z');
    const expired = new Date('2026-11-30T09:00:00.000Z');
    const result = calculateNextPeriod({
      cycle: 'monthly',
      now,
      subscriptionStatus: 'ACTIVE',
      currentPeriodEnd: expired.toISOString(),
    });
    expect(result.carriedOverSource).toBe('none');
    expect(Math.round((result.periodEnd.getTime() - now.getTime()) / DAY_MS)).toBe(30);
  });

  test('yearly plans handle leap years accurately', () => {
    expect(addOneCalendarYear(new Date('2028-02-29T08:00:00.000Z')).toISOString()).toBe('2029-02-28T08:00:00.000Z');
    expect(addOneCalendarYear(new Date('2027-03-01T08:00:00.000Z')).toISOString()).toBe('2028-03-01T08:00:00.000Z');
    const leapSpan = calculateNextPeriod({
      cycle: 'yearly',
      now: new Date('2028-01-15T08:00:00.000Z'),
      subscriptionStatus: 'INACTIVE',
    });
    expect(leapSpan.periodEnd.toISOString()).toBe('2029-01-15T08:00:00.000Z');
    expect(Math.round((leapSpan.periodEnd.getTime() - leapSpan.periodStart.getTime()) / DAY_MS)).toBe(366);
  });
});

describe('mid-period proration and plan changes', () => {
  const basic10: PlanSelection = { tier: 'basic', units: 10, sms: 0, email: 500, cycle: 'monthly' };
  const pro10: PlanSelection = { tier: 'pro', units: 10, sms: 50, email: 500, cycle: 'monthly' };
  const portfolio10: PlanSelection = { tier: 'portfolio', units: 10, sms: 50, email: 500, cycle: 'monthly' };

  test('prorates a mid-period upgrade in whole ngwee, rounded down in the user favour', () => {
    const start = new Date('2026-11-01T00:00:00.000Z');
    const end = new Date('2026-12-01T00:00:00.000Z'); // 30 days
    const now = new Date('2026-11-16T00:00:00.000Z'); // 15 days remaining

    const diff = quotePlan(pro10).amountDueNgwee - quotePlan(basic10).amountDueNgwee;
    const proration = calculateProratedUpgrade({ currentPlan: basic10, targetPlan: pro10, periodStart: start, periodEnd: end, now });
    expect(proration.remainingDays).toBe(15);
    expect(proration.totalDays).toBe(30);
    expect(proration.proratedDueNgwee).toBe(Math.floor((diff * 15) / 30));
    expect(Number.isInteger(proration.proratedDueNgwee)).toBe(true);
  });

  test('downgrade is blocked when actual units exceed the target plan units', () => {
    const decision = evaluatePlanChange({
      currentPlan: pro10,
      targetPlan: { ...basic10, units: 5 },
      actualUnits: 8,
      periodStart: new Date('2026-11-01T00:00:00.000Z'),
      periodEnd: new Date('2026-12-01T00:00:00.000Z'),
      now: new Date('2026-11-10T00:00:00.000Z'),
    });
    expect(decision.kind).toBe('blocked');
    if (decision.kind === 'blocked') {
      expect(decision.unitsToRemove).toBe(3);
    }
  });

  test('allowed downgrade takes effect at the next billing date and lists lost features', () => {
    const end = new Date('2026-12-01T00:00:00.000Z');
    const decision = evaluatePlanChange({
      currentPlan: portfolio10,
      targetPlan: basic10,
      actualUnits: 8,
      periodStart: new Date('2026-11-01T00:00:00.000Z'),
      periodEnd: end,
      now: new Date('2026-11-10T00:00:00.000Z'),
    });
    expect(decision.kind).toBe('downgrade');
    if (decision.kind === 'downgrade') {
      expect(decision.effectiveAt.toISOString()).toBe(end.toISOString());
      expect(decision.lostFeatures).toContain('qrCodes');
      expect(decision.lostFeatures).toContain('automations');
    }
  });
});

describe('tenant rent proration and partial/overpayment allocation', () => {
  test('prorates mid-month move-in accurately in leap-year and non-leap February', () => {
    // Leap year Feb 2028 has 29 days; moving in on 15 Feb -> 15 days charged (15..29 inclusive)
    const leap = calculateProratedFirstRent(2900, new Date('2028-02-15T00:00:00.000Z'));
    expect(leap.daysInMonth).toBe(29);
    expect(leap.daysCharged).toBe(15);
    expect(leap.amount).toBe(1500);

    // Non-leap Feb 2027 has 28 days; moving in on 15 Feb -> 14 days charged
    const nonLeap = calculateProratedFirstRent(2800, new Date('2027-02-15T00:00:00.000Z'));
    expect(nonLeap.daysInMonth).toBe(28);
    expect(nonLeap.daysCharged).toBe(14);
    expect(nonLeap.amount).toBe(1400);
  });

  test('allocates part payments and overpayments in integer ngwee without float drift', () => {
    const partial = allocateTenantPayments(2500.3, [1000.1, 500.2]);
    expect(partial.arrearsNgwee).toBe(100000);
    expect(partial.arrears).toBe(1000);
    expect(partial.creditNgwee).toBe(0);

    const overpaid = allocateTenantPayments(2500, [1500, 1400.55]);
    expect(overpaid.arrearsNgwee).toBe(0);
    expect(overpaid.creditNgwee).toBe(40055);
    expect(overpaid.credit).toBe(400.55);
  });
});

describe('Basic tier, mixed property weights and lifecycle modes', () => {
  test('Basic tier parses, quotes in integer ngwee, and gates automations to Pro+', () => {
    const basic = parsePlan({ tier: 'basic', units: 10, sms: 0, email: 500, cycle: 'monthly' });
    expect(basic).not.toBeNull();
    const quote = quotePlan(basic!);
    expect(quote.monthlyNgwee).toBe(toNgwee(674.99) + toNgwee(350));
    expect(planIncludes({ tier: 'basic' }, 'automations')).toBe(false);
    expect(planIncludes({ tier: 'pro' }, 'automations')).toBe(true);
    expect(planIncludes({ isTrial: true }, 'automations')).toBe(true);
  });

  test('mixed property pricing allocates exact line totals and respects weight overrides', () => {
    const mix = quoteMixedPortfolio(
      [
        { type: 'Boarding House', units: 10 },
        { type: 'Shopping Complex', units: 10 },
      ],
      { tier: 'pro', cycle: 'monthly', includeSuggestedSms: false }
    );
    expect(mix.totalRawUnits).toBe(20);
    expect(mix.totalWeightedUnits).toBe(25); // 10*1 + 10*1.5
    const sumLines = mix.lines.reduce((s, l) => s + l.amountNgwee, 0);
    expect(sumLines + mix.platformNgwee).toBe(mix.monthlyNgwee);
    expect(mix.lines[1].amountNgwee).toBeGreaterThan(mix.lines[0].amountNgwee);

    // Founder override weights change total without modifying code
    const tuned = quoteMixedPortfolio([{ type: 'Shopping Complex', units: 10 }], {
      tier: 'pro',
      cycle: 'monthly',
      includeSuggestedSms: false,
      weights: { 'Shopping Complex': 2 },
    });
    expect(tuned.totalWeightedUnits).toBe(20);

    // Large portfolio triggers Talk to us
    const large = quoteMixedPortfolio([{ type: 'Office Building', units: 150 }], {
      tier: 'pro',
      cycle: 'monthly',
    });
    expect(large.isPortfolioScale).toBe(true);
  });

  test('accountLifecycleMode tracks trial -> 3-day grace -> limited view-and-add mode', () => {
    const trialEnd = '2026-11-15T00:00:00.000Z';
    expect(accountLifecycleMode({ subscription_status: 'TRIAL', trial_end_date: trialEnd }, new Date('2026-11-10T00:00:00.000Z'))).toBe('trial');
    expect(accountLifecycleMode({ subscription_status: 'TRIAL', trial_end_date: trialEnd }, new Date('2026-11-17T00:00:00.000Z'))).toBe('grace');
    expect(accountLifecycleMode({ subscription_status: 'TRIAL', trial_end_date: trialEnd }, new Date('2026-11-19T00:00:00.000Z'))).toBe('limited');
    expect(accountLifecycleMode({ role: 'ADMIN', subscription_status: 'INACTIVE' }, new Date('2026-11-19T00:00:00.000Z'))).toBe('admin');
  });
});
