import { addDays, addMonths, differenceInCalendarDays, isAfter, isBefore, parseISO, startOfDay } from 'date-fns';
import { leaseHasEnded, rentFallsDueUntil } from '@/lib/lease';
import type { Tenant } from '@/lib/types';

/** Days after a due date before unpaid rent counts as overdue. */
export const RENT_GRACE_DAYS = 7;

/** Zambia is UTC+2 all year, with no daylight saving. */
const LUSAKA_OFFSET_MS = 2 * 60 * 60 * 1000;

export type RentDetails = {
    /** From the balance alone, so an ended lease never hides money owed. */
    rentStatus: Tenant['rentStatus'];
    /** The oldest unpaid due date when rent is owed, otherwise the next one. */
    nextDueDate: string;
    /** Positive means owed, negative means credit. */
    balance: number;
    /** The end date has passed. Shown beside the rent status, never instead of it. */
    leaseEnded: boolean;
};

/** What tenants owe in total: each one's unpaid balance, never less than nothing. */
export function totalOwed(tenants: Pick<Tenant, 'balance'>[]): number {
    return tenants.reduce((sum, tenant) => sum + Math.max(0, Number(tenant.balance) || 0), 0);
}

/**
 * Today's calendar date in Lusaka, as local midnight. On a UTC server this keeps
 * dates in step with what the landlord and tenant see on their phones.
 */
export function lusakaToday(now = new Date()): Date {
    const lusaka = new Date(now.getTime() + LUSAKA_OFFSET_MS);
    return new Date(lusaka.getUTCFullYear(), lusaka.getUTCMonth(), lusaka.getUTCDate());
}

/**
 * Rent falls due each month on the day the lease started. Payments fill the
 * oldest months first, so the first month not fully paid is the one owed.
 * A tenant who stays after the lease ends keeps owing rent each month, until
 * the landlord records a move-out date (see src/lib/lease.ts).
 */
export function calculateRentDetails(
    tenant: Pick<Tenant, 'leaseStartDate' | 'leaseEndDate' | 'rentAmount' | 'paymentHistory'> & { leaseEndPlan?: unknown },
    today = startOfDay(new Date())
): RentDetails {
    const leaseStart = startOfDay(parseISO(tenant.leaseStartDate));
    const rentAmount = Number(tenant.rentAmount) || 0;
    const totalPaid = (tenant.paymentHistory || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
    const leaseEnded = leaseHasEnded(tenant.leaseEndDate, today);

    if (Number.isNaN(leaseStart.getTime()) || rentAmount <= 0) {
        return { rentStatus: 'Paid', nextDueDate: (Number.isNaN(leaseStart.getTime()) ? today : leaseStart).toISOString(), balance: 0, leaseEnded };
    }

    // Count every due date up to and including the last day rent falls due.
    const lastDueDay = rentFallsDueUntil(tenant, today);
    let monthsDue = 0;
    let dueDate = leaseStart;
    while (!isAfter(dueDate, lastDueDay)) {
        monthsDue++;
        dueDate = addMonths(leaseStart, monthsDue);
    }

    const balance = monthsDue * rentAmount - totalPaid;
    const fullyPaidMonths = Math.floor(totalPaid / rentAmount);
    const nextDueDate = addMonths(leaseStart, fullyPaidMonths);

    let rentStatus: Tenant['rentStatus'] = 'Paid';
    if (balance > 0) {
        rentStatus = isBefore(today, addDays(nextDueDate, RENT_GRACE_DAYS)) ? 'Pending' : 'Overdue';
    }

    return { rentStatus, nextDueDate: nextDueDate.toISOString(), balance, leaseEnded };
}

/** Whole calendar days from `from` to `to`. Negative when `to` is earlier. */
export function daysUntil(to: Date | string, from: Date): number {
    return differenceInCalendarDays(typeof to === 'string' ? parseISO(to) : to, from);
}
