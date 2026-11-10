import { describe, expect, test } from 'bun:test';
import { attentionSummary, planTenantMessages } from '@/lib/automation/planner';
import { DEFAULT_AUTOMATION_SETTINGS } from '@/lib/automation/settings';
import { leaseEndLabel, leaseHasEnded, readLeaseEndPlan, rentFallsDueUntil } from '@/lib/lease';
import { calculateRentDetails, totalOwed } from '@/lib/rent';
import type { Payment, Tenant } from '@/lib/types';

const day = (value: string) => new Date(`${value}T00:00:00`);
const paid = (...amounts: number[]): Payment[] =>
  amounts.map((amount, index) => ({ id: `p${index}`, date: '2026-01-01', amount, method: 'Cash' }));

// A K1,000 lease from 1 January to 30 June 2026.
const base = {
  id: 't1',
  name: 'Chanda Mwila',
  property: 'Kabulonga Court',
  unit: 'Flat 1',
  rentAmount: 1000,
  leaseStartDate: '2026-01-01',
  leaseEndDate: '2026-06-30',
  paymentHistory: [] as Payment[],
};

describe('when a lease has ended', () => {
  test('the end date itself is still part of the lease', () => {
    expect(leaseHasEnded('2026-06-30', day('2026-06-30'))).toBe(false);
    expect(leaseHasEnded('2026-06-30', day('2026-07-01'))).toBe(true);
    expect(leaseHasEnded('not a date', day('2026-07-01'))).toBe(false);
    expect(leaseHasEnded(undefined, day('2026-07-01'))).toBe(false);
  });

  test('an ended lease keeps its money owed visible, as Overdue', () => {
    // Paid January to June; July and August are owed while the tenant stays on.
    const rent = calculateRentDetails({ ...base, paymentHistory: paid(6000) }, day('2026-08-20'));
    expect(rent.leaseEnded).toBe(true);
    expect(rent.balance).toBe(2000);
    expect(rent.rentStatus).toBe('Overdue');
  });

  test('a tenant who is paid up after the lease ends is Paid, not hidden', () => {
    const rent = calculateRentDetails({ ...base, paymentHistory: paid(8000) }, day('2026-08-20'));
    expect(rent).toMatchObject({ leaseEnded: true, balance: 0, rentStatus: 'Paid' });
  });

  test('rent stops falling due from the move-out date', () => {
    const leaving = { ...base, paymentHistory: paid(6000), leaseEndPlan: { choice: 'leaving', moveOutDate: '2026-08-01', updatedAt: '' } };
    // Due dates: 1 Jul is owed; 1 Aug is the move-out day, so not owed; nothing after.
    expect(calculateRentDetails(leaving, day('2026-10-15')).balance).toBe(1000);
    // Moving out mid-month still owes that month.
    const midMonth = { ...leaving, leaseEndPlan: { ...leaving.leaseEndPlan, moveOutDate: '2026-08-15' } };
    expect(calculateRentDetails(midMonth, day('2026-10-15')).balance).toBe(2000);
    // A move-out date still ahead changes nothing yet.
    expect(rentFallsDueUntil(midMonth, day('2026-08-10'))).toEqual(day('2026-08-10'));
  });

  test('a move-out plan does nothing while the lease still runs', () => {
    const early = { ...base, leaseEndPlan: { choice: 'leaving', moveOutDate: '2026-03-01', updatedAt: '' } };
    expect(rentFallsDueUntil(early, day('2026-04-10'))).toEqual(day('2026-04-10'));
  });
});

describe('the lease badge', () => {
  const after = day('2026-07-10');
  test('nothing while the lease runs', () => {
    expect(leaseEndLabel(base, day('2026-06-30'))).toBeNull();
  });
  test('"Lease ended" until the landlord picks a next step', () => {
    expect(leaseEndLabel(base, after)).toEqual({ text: 'Lease ended', tone: 'decide' });
  });
  test('each next step has its own label', () => {
    const plan = (value: object) => ({ ...base, leaseEndPlan: { updatedAt: '', ...value } });
    expect(leaseEndLabel(plan({ choice: 'renewing' }), after)?.text).toBe('Renewing');
    expect(leaseEndLabel(plan({ choice: 'eviction' }), after)).toEqual({ text: 'Eviction in progress', tone: 'serious' });
    expect(leaseEndLabel(plan({ choice: 'leaving', moveOutDate: '2026-07-31' }), after)?.text).toBe('Leaving 31 Jul');
    expect(leaseEndLabel(plan({ choice: 'leaving', moveOutDate: '2026-07-31' }), day('2026-07-31'))?.text).toBe('Leaving 31 Jul');
    expect(leaseEndLabel(plan({ choice: 'leaving', moveOutDate: '2026-07-31' }), day('2026-08-01'))?.text).toBe('Move-out date passed');
  });
  test('never says "evicted" on its own', () => {
    expect(leaseEndLabel(base, day('2027-06-30'))?.text).not.toMatch(/evict/i);
  });
});

describe('stored plans are read defensively', () => {
  test('rejects anything malformed', () => {
    expect(readLeaseEndPlan(null)).toBeNull();
    expect(readLeaseEndPlan('renewing')).toBeNull();
    expect(readLeaseEndPlan({ choice: 'evicted' })).toBeNull();
  });
  test('drops a move-out date that is not a real yyyy-MM-dd day, or not for leaving', () => {
    expect(readLeaseEndPlan({ choice: 'leaving', moveOutDate: '31/07/2026' })).toEqual({ choice: 'leaving', updatedAt: '' });
    expect(readLeaseEndPlan({ choice: 'leaving', moveOutDate: '2026-13-45' })).toEqual({ choice: 'leaving', updatedAt: '' });
    expect(readLeaseEndPlan({ choice: 'renewing', moveOutDate: '2026-07-31' })).toEqual({ choice: 'renewing', updatedAt: '' });
  });
});

describe('totals and automations', () => {
  test('what tenants owe counts every unpaid month, and never a credit', () => {
    expect(totalOwed([{ balance: 2500 }, { balance: -1000 }, { balance: 0 }, {}])).toBe(2500);
  });

  test('no automatic rent reminders once a lease has ended, but the owner briefing still sees the arrears', () => {
    const settings = { ...DEFAULT_AUTOMATION_SETTINGS, rentReminders: { ...DEFAULT_AUTOMATION_SETTINGS.rentReminders, enabled: true } };
    // January to July paid; 8 August is 7 days after the unpaid 1 August: an overdue reminder day for a running lease.
    const ended = { ...base, paymentHistory: paid(7000) } as unknown as Tenant;
    const today = day('2026-08-08');
    expect(planTenantMessages(ended, settings, today)).toEqual([]);
    const running = { ...ended, leaseEndDate: '2027-06-30' } as Tenant;
    expect(planTenantMessages(running, settings, today).length).toBeGreaterThan(0);
    expect(attentionSummary([ended], [], today).overdue).toHaveLength(1);
  });
});
