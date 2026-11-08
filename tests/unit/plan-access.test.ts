import { describe, expect, test } from 'bun:test';
import { planIncludes, TRIAL_FEATURES } from '@/lib/pricing';
import { planAccess } from '@/lib/subscription-access';

const now = new Date('2026-11-07T12:00:00Z');
const NEXT_MONTH = '2026-12-07T12:00:00Z';
const LAST_MONTH = '2026-10-07T12:00:00Z';
// Inside the 3 day grace period after the end date.
const TWO_DAYS_AGO = '2026-11-05T12:00:00Z';

const qr = (profile: Record<string, unknown>, tier: string | null = null) =>
  planIncludes(planAccess(profile, tier, now), 'qrCodes');

describe('QR codes are for Portfolio, current trials and owners', () => {
  test('owner (admin) accounts get them on any plan', () => {
    expect(qr({ role: 'ADMIN', subscription_status: 'INACTIVE' })).toBe(true);
  });

  test('a current free trial gets them', () => {
    expect(TRIAL_FEATURES).toContain('qrCodes');
    expect(qr({ subscription_status: 'TRIAL', trial_end_date: NEXT_MONTH })).toBe(true);
  });

  test('an ended trial does not', () => {
    expect(qr({ subscription_status: 'TRIAL', trial_end_date: LAST_MONTH })).toBe(false);
  });

  test('a trial with no end date counts as ended', () => {
    expect(qr({ subscription_status: 'TRIAL', trial_end_date: null })).toBe(false);
  });

  test('a paid Portfolio plan gets them, including during the grace period', () => {
    expect(qr({ subscription_status: 'ACTIVE', current_period_end: NEXT_MONTH }, 'portfolio')).toBe(true);
    expect(qr({ subscription_status: 'ACTIVE', current_period_end: TWO_DAYS_AGO }, 'portfolio')).toBe(true);
  });

  test('a paid Pro plan does not', () => {
    expect(qr({ subscription_status: 'ACTIVE', current_period_end: NEXT_MONTH }, 'pro')).toBe(false);
  });

  test('a lapsed Portfolio plan does not', () => {
    expect(qr({ subscription_status: 'ACTIVE', current_period_end: LAST_MONTH }, 'portfolio')).toBe(false);
    expect(qr({ subscription_status: 'INACTIVE' }, 'portfolio')).toBe(false);
  });

  test('access granted by hand follows its billing tier', () => {
    expect(qr({ subscription_status: 'ACTIVE', current_period_end: null }, 'portfolio')).toBe(true);
    expect(qr({ subscription_status: 'ACTIVE', current_period_end: null }, null)).toBe(false);
  });

  test('a missing profile gets nothing', () => {
    expect(planIncludes(planAccess(undefined, 'portfolio', now), 'qrCodes')).toBe(false);
  });
});
