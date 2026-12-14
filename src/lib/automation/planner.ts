// Pure planning logic, shared by the daily server run and the "Coming up" preview.

import { addDays, parseISO, startOfDay } from 'date-fns';
import { calculateRentDetails, daysUntil, RENT_GRACE_DAYS } from '@/lib/rent';
import { formatUnitReference, propertyVocabulary } from '@/lib/property-vocabulary';
import { tenantInProperty } from '@/lib/units';
import type { Property, Tenant, UtilityBill } from '@/lib/types';
import { formatAmount, formatLongDate, ymd, type AutomationKind, type AutomationSettings } from './settings';

export type PlannedMessage = {
    kind: AutomationKind;
    /** Unique per tenant and occasion, so each message is sent at most once. */
    key: string;
    tenantId: string;
    tenantName: string;
    values: Record<string, string>;
};

type PlannableTenant = Pick<
    Tenant,
    'id' | 'name' | 'property' | 'propertyId' | 'unit' | 'rentAmount' | 'leaseStartDate' | 'leaseEndDate' | 'paymentHistory' | 'remindersPaused' | 'leaseEndPlan'
>;

type PlannableProperty = Pick<Property, 'type' | 'customVocabulary'>;

function baseValues(tenant: PlannableTenant, property?: PlannableProperty): Record<string, string> {
    const unit = String(tenant.unit ?? '');
    const vocab = propertyVocabulary(property);
    return {
        name: tenant.name,
        property: tenant.property,
        unit,
        unit_type: vocab.unitSingular,
        unit_ref: formatUnitReference(unit, vocab),
    };
}

/** The messages a tenant is due to receive on `today`, if any. */
export function planTenantMessages(
    tenant: PlannableTenant,
    settings: AutomationSettings,
    today: Date,
    property?: PlannableProperty
): PlannedMessage[] {
    if (tenant.remindersPaused) return [];

    const planned: PlannedMessage[] = [];
    const add = (kind: AutomationKind, key: string, values: Record<string, string>) =>
        planned.push({ kind, key, tenantId: tenant.id, tenantName: tenant.name, values: { ...baseValues(tenant, property), ...values } });

    const leaseEnd = startOfDay(parseISO(tenant.leaseEndDate));
    const daysToLeaseEnd = Number.isNaN(leaseEnd.getTime()) ? NaN : daysUntil(leaseEnd, today);
    const rent = calculateRentDetails(tenant, today);
    const rentAmount = Number(tenant.rentAmount) || 0;
    const reminders = settings.rentReminders;

    // Once a lease has ended the landlord decides what happens next, so reminders stop until it is renewed.
    if (reminders.enabled && !rent.leaseEnded && rentAmount > 0) {
        const dueDate = parseISO(rent.nextDueDate);
        const days = daysUntil(dueDate, today);
        const dueValues = { due_date: formatLongDate(dueDate) };

        if (rent.balance <= 0) {
            // Paid up. Any credit reduces what the next due date asks for.
            const nextAmount = rentAmount + rent.balance;
            const beforeLeaseEnds = Number.isNaN(daysToLeaseEnd) || days < daysToLeaseEnd;
            if (days > 0 && days <= reminders.daysBefore && nextAmount > 0 && beforeLeaseEnds) {
                add('before_due', `before_due:${ymd(dueDate)}`, { ...dueValues, amount: formatAmount(nextAmount) });
            }
        } else {
            const daysLate = -days;
            const owed = { ...dueValues, amount: formatAmount(rent.balance) };

            if (daysLate === 0 && reminders.onDueDate) {
                add('due_today', `due_today:${ymd(dueDate)}`, owed);
            }

            if (daysLate >= RENT_GRACE_DAYS && reminders.overdue) {
                const step = Math.floor((daysLate - RENT_GRACE_DAYS) / reminders.overdueEveryDays);
                if (step < reminders.overdueMaxReminders) {
                    add('overdue', `overdue:${ymd(dueDate)}:${step}`, owed);
                }
            }
        }
    }

    if (settings.leaseRenewal.enabled && daysToLeaseEnd > 0 && daysToLeaseEnd <= settings.leaseRenewal.daysBefore) {
        add('lease_ending', `lease_ending:${ymd(leaseEnd)}`, { lease_end_date: formatLongDate(leaseEnd) });
    }

    return planned;
}

export type ScheduledMessage = PlannedMessage & { date: Date };

/**
 * What the daily run will send over the next `days` days, assuming nothing is
 * paid in the meantime. Each message appears once, on the first day it is due.
 */
export function upcomingSchedule(
    tenants: PlannableTenant[],
    settings: AutomationSettings,
    today: Date,
    days: number,
    alreadySent: Set<string> = new Set(),
    properties: Pick<Property, 'id' | 'name' | 'type' | 'customVocabulary'>[] = []
): ScheduledMessage[] {
    const seen = new Set<string>();
    const schedule: ScheduledMessage[] = [];

    for (let offset = 0; offset < days; offset++) {
        const date = addDays(today, offset);
        for (const tenant of tenants) {
            const property = properties.find((p) => tenantInProperty(tenant, p));
            for (const message of planTenantMessages(tenant, settings, date, property)) {
                const id = `${tenant.id}|${message.key}`;
                if (seen.has(id) || alreadySent.has(id)) continue;
                seen.add(id);
                schedule.push({ ...message, date });
            }
        }
    }

    return schedule;
}

export type AttentionSummary = {
    overdue: { name: string; property: string; unit: string; amount: number; since: Date }[];
    leasesEnding: { name: string; property: string; unit: string; endDate: Date; days: number }[];
    billsDue: { property: string; type: string; amount: number; dueDate: Date; overdue: boolean }[];
};

/** What a landlord should know about today, for the owner briefing. */
export function attentionSummary(tenants: PlannableTenant[], bills: UtilityBill[], today: Date): AttentionSummary {
    const overdue: AttentionSummary['overdue'] = [];
    const leasesEnding: AttentionSummary['leasesEnding'] = [];

    for (const tenant of tenants) {
        const rent = calculateRentDetails(tenant, today);
        if (rent.rentStatus === 'Overdue') {
            overdue.push({ name: tenant.name, property: tenant.property, unit: String(tenant.unit ?? ''), amount: rent.balance, since: parseISO(rent.nextDueDate) });
        }

        const endDate = startOfDay(parseISO(tenant.leaseEndDate));
        const days = daysUntil(endDate, today);
        if (days >= 0 && days <= 30) {
            leasesEnding.push({ name: tenant.name, property: tenant.property, unit: String(tenant.unit ?? ''), endDate, days });
        }
    }

    const billsDue = bills
        .filter((bill) => bill.status !== 'Paid' && bill.dueDate)
        .map((bill) => {
            const dueDate = startOfDay(parseISO(bill.dueDate));
            return { property: bill.propertyName, type: bill.utilityType, amount: Number(bill.amount) || 0, dueDate, overdue: daysUntil(dueDate, today) < 0 };
        })
        .filter((bill) => !Number.isNaN(bill.dueDate.getTime()) && daysUntil(bill.dueDate, today) <= 7);

    return {
        overdue: overdue.sort((a, b) => b.amount - a.amount),
        leasesEnding: leasesEnding.sort((a, b) => a.days - b.days),
        billsDue: billsDue.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime()),
    };
}
