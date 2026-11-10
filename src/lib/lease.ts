import { format, isAfter, isValid, parseISO, startOfDay, subDays } from 'date-fns';

/**
 * What happens once a lease has ended. In Zambia many tenants stay on after the
 * end date and keep paying, and an eviction needs written notice and, if the
 * tenant stays, a court order. So Assetta never treats an ended lease as an
 * eviction by itself: it says "Lease ended" and the landlord picks the next
 * step on the tenant's page. Rent keeps falling due while the tenant stays, so
 * an ended lease never hides money owed.
 */
export const LEASE_END_CHOICES = ['renewing', 'leaving', 'eviction'] as const;
export type LeaseEndChoice = (typeof LEASE_END_CHOICES)[number];

export type LeaseEndPlan = {
  choice: LeaseEndChoice;
  /** yyyy-MM-dd, for 'leaving' only. */
  moveOutDate?: string;
  updatedAt: string;
};

type LeaseFields = { leaseEndDate?: string; leaseEndPlan?: unknown };

const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

function day(value: string | undefined): Date | null {
  const date = startOfDay(parseISO(value ?? ''));
  return isValid(date) ? date : null;
}

/** The stored plan, or null when it is missing or malformed. */
export function readLeaseEndPlan(value: unknown): LeaseEndPlan | null {
  if (!value || typeof value !== 'object') return null;
  const plan = value as Record<string, unknown>;
  if (!LEASE_END_CHOICES.includes(plan.choice as LeaseEndChoice)) return null;
  const choice = plan.choice as LeaseEndChoice;
  const moveOutDate =
    choice === 'leaving' && typeof plan.moveOutDate === 'string' && DAY_FORMAT.test(plan.moveOutDate) && day(plan.moveOutDate)
      ? plan.moveOutDate
      : undefined;
  return { choice, ...(moveOutDate ? { moveOutDate } : {}), updatedAt: typeof plan.updatedAt === 'string' ? plan.updatedAt : '' };
}

/** True once today is after the end date. The end date itself is still part of the lease. */
export function leaseHasEnded(leaseEndDate: string | undefined, today: Date): boolean {
  const end = day(leaseEndDate);
  return end !== null && isAfter(today, end);
}

/**
 * The last day on which rent can fall due. A tenant who stays after the end
 * date keeps owing rent each month; once the landlord records a move-out date,
 * rent stops falling due from that day.
 */
export function rentFallsDueUntil(tenant: LeaseFields, today: Date): Date {
  const plan = readLeaseEndPlan(tenant.leaseEndPlan);
  if (plan?.choice !== 'leaving' || !plan.moveOutDate || !leaseHasEnded(tenant.leaseEndDate, today)) return today;
  const lastDay = subDays(day(plan.moveOutDate)!, 1);
  return isAfter(lastDay, today) ? today : lastDay;
}

export type LeaseLabel = { text: string; tone: 'decide' | 'calm' | 'serious' };

/** The badge shown beside the rent status once a lease has ended, or null while it runs. */
export function leaseEndLabel(tenant: LeaseFields, today: Date): LeaseLabel | null {
  if (!leaseHasEnded(tenant.leaseEndDate, today)) return null;
  const plan = readLeaseEndPlan(tenant.leaseEndPlan);
  switch (plan?.choice) {
    case 'renewing':
      return { text: 'Renewing', tone: 'calm' };
    case 'eviction':
      return { text: 'Eviction in progress', tone: 'serious' };
    case 'leaving': {
      const moveOut = day(plan.moveOutDate);
      if (!moveOut) return { text: 'Moving out', tone: 'calm' };
      return isAfter(today, moveOut) ? { text: 'Move-out date passed', tone: 'decide' } : { text: `Leaving ${format(moveOut, 'd MMM')}`, tone: 'calm' };
    }
    default:
      return { text: 'Lease ended', tone: 'decide' };
  }
}
