import { addDays, addMonths, differenceInCalendarDays, isAfter, isBefore, parseISO, startOfDay } from 'date-fns';
import type { Tenant } from '@/lib/types';

/** Days after a due date before unpaid rent counts as overdue. */
export const RENT_GRACE_DAYS = 7;

/** Zambia is UTC+2 all year, with no daylight saving. */
const LUSAKA_OFFSET_MS = 2 * 60 * 60 * 1000;

export type RentDetails = {
    rentStatus: Tenant['rentStatus'];
    /** The oldest unpaid due date when rent is owed, otherwise the next one. */
    nextDueDate: string;
    /** Positive means owed, negative means credit. */
    balance: number;
};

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
 */
export function calculateRentDetails(
    tenant: Pick<Tenant, 'leaseStartDate' | 'leaseEndDate' | 'rentAmount' | 'paymentHistory'>,
    today = startOfDay(new Date())
): RentDetails {
    const leaseStart = startOfDay(parseISO(tenant.leaseStartDate));
    const rentAmount = Number(tenant.rentAmount) || 0;
    const totalPaid = (tenant.paymentHistory || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);

    if (Number.isNaN(leaseStart.getTime()) || rentAmount <= 0) {
        return { rentStatus: 'Paid', nextDueDate: (Number.isNaN(leaseStart.getTime()) ? today : leaseStart).toISOString(), balance: 0 };
    }

    // Count every due date up to and including today.
    let monthsDue = 0;
    let dueDate = leaseStart;
    while (!isAfter(dueDate, today)) {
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

    if (isAfter(today, startOfDay(parseISO(tenant.leaseEndDate)))) {
        rentStatus = 'Expired';
    }

    return { rentStatus, nextDueDate: nextDueDate.toISOString(), balance };
}

/** Whole calendar days from `from` to `to`. Negative when `to` is earlier. */
export function daysUntil(to: Date | string, from: Date): number {
    return differenceInCalendarDays(typeof to === 'string' ? parseISO(to) : to, from);
}
