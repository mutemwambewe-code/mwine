import { describe, expect, test } from 'bun:test';
import { LAPSED_REPORT_DAYS, acceptsSubmissions, hasQrAccess } from '@/lib/qr/access';
import { SUBSCRIPTION_GRACE_DAYS } from '@/lib/subscription-access';

const now = new Date('2026-11-07T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY).toISOString();

const portfolio = (periodEnd: string | null, status = 'ACTIVE') => ({ subscription_status: status as 'ACTIVE', current_period_end: periodEnd });
const LAST_DAY = SUBSCRIPTION_GRACE_DAYS + LAPSED_REPORT_DAYS;

describe('hasQrAccess', () => {
  test('Portfolio, current trials and owners have it', () => {
    expect(hasQrAccess(portfolio(daysAgo(-10)), 'portfolio', now)).toBe(true);
    expect(hasQrAccess({ subscription_status: 'TRIAL', trial_end_date: daysAgo(-5) }, null, now)).toBe(true);
    expect(hasQrAccess({ role: 'ADMIN' }, null, now)).toBe(true);
  });

  test('Pro and lapsed accounts do not', () => {
    expect(hasQrAccess(portfolio(daysAgo(-10)), 'pro', now)).toBe(false);
    expect(hasQrAccess(portfolio(daysAgo(10)), 'portfolio', now)).toBe(false);
  });
});

describe('acceptsSubmissions', () => {
  test('both codes work while the account has QR access', () => {
    expect(acceptsSubmissions('apply', portfolio(daysAgo(-10)), 'portfolio', now)).toBe(true);
    expect(acceptsSubmissions('report', portfolio(daysAgo(-10)), 'portfolio', now)).toBe(true);
  });

  test('after a Portfolio payment lapses, Report keeps working and Apply pauses', () => {
    expect(acceptsSubmissions('report', portfolio(daysAgo(10)), 'portfolio', now)).toBe(true);
    expect(acceptsSubmissions('apply', portfolio(daysAgo(10)), 'portfolio', now)).toBe(false);
  });

  test(`Report stops ${LAPSED_REPORT_DAYS} days after the grace period`, () => {
    expect(acceptsSubmissions('report', portfolio(daysAgo(LAST_DAY)), 'portfolio', now)).toBe(true);
    expect(acceptsSubmissions('report', portfolio(daysAgo(LAST_DAY + 1)), 'portfolio', now)).toBe(false);
  });

  test('a cancelled Portfolio account gets the same short window', () => {
    expect(acceptsSubmissions('report', portfolio(daysAgo(10), 'CANCELED'), 'portfolio', now)).toBe(true);
  });

  test('Pro accounts and ended trials get neither', () => {
    expect(acceptsSubmissions('report', portfolio(daysAgo(-10)), 'pro', now)).toBe(false);
    expect(acceptsSubmissions('report', { subscription_status: 'TRIAL', trial_end_date: daysAgo(30) }, null, now)).toBe(false);
    expect(acceptsSubmissions('apply', { subscription_status: 'TRIAL', trial_end_date: daysAgo(30) }, null, now)).toBe(false);
  });

  test('a broken end date counts as lapsed', () => {
    expect(acceptsSubmissions('report', portfolio('not a date'), 'portfolio', now)).toBe(false);
    expect(acceptsSubmissions('report', undefined, 'portfolio', now)).toBe(false);
  });
});
