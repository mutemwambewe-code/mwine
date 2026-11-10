import type { DocumentData, Firestore, QuerySnapshot } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { LEGACY_ALLOWANCES, TRIAL_ALLOWANCES, planIncludes, type MeteredKey, type PlanSelection } from '@/lib/pricing';
import { planAccess } from '@/lib/subscription-access';
import { unitLimitFor } from '@/lib/unit-allowance';

// Server-only. These top-level collections have no Firestore rules, so only the
// Admin SDK can reach them and a customer cannot edit their own allowances.
const BILLING_PROFILES = 'billing_profiles';
const USAGE = 'usage';

export type BillingProfile = PlanSelection & { updatedAt: string };

export type Reservation =
    | { allowed: true; release: (unused?: number) => Promise<void> }
    | { allowed: false; message: string };

type Allowances = Record<MeteredKey, number>;

function periodKey(status: unknown, now = new Date()): string {
    return status === 'TRIAL' ? 'trial' : now.toISOString().slice(0, 7);
}

function allowancesFor(
    user: Record<string, unknown> | undefined,
    billing: Partial<BillingProfile> | undefined
): Allowances {
    if (user?.subscription_status === 'TRIAL') return TRIAL_ALLOWANCES;
    if (billing?.sms !== undefined && billing?.email !== undefined) {
        return { sms: billing.sms, email: billing.email };
    }
    return LEGACY_ALLOWANCES;
}

export const billingProfileRef = (db: Firestore, uid: string) => db.collection(BILLING_PROFILES).doc(uid);

const propertiesRef = (db: Firestore, uid: string) => db.collection('users').doc(uid).collection('properties');

/** Clients can write property records, so only whole positive counts are trusted. */
function billableUnits(properties: QuerySnapshot<DocumentData>): number {
    return properties.docs.reduce((total, property) => {
        const units = Number(property.data().units);
        return Number.isInteger(units) && units > 0 ? total + units : total;
    }, 0);
}

/** How long a unit count is reused for sending checks, per server instance. */
const UNIT_COUNT_TTL_MS = 60_000;
const MAX_CACHED_ACCOUNTS = 5_000;
const unitCounts = new Map<string, { units: number; at: number }>();

/**
 * The account's unit count for the sending check, reused for a minute. A run of
 * automated messages would otherwise re-read every property for every message.
 * Billing (countUserUnits) always counts fresh.
 */
async function unitsForSending(db: Firestore, uid: string): Promise<number> {
    const cached = unitCounts.get(uid);
    if (cached && Date.now() - cached.at < UNIT_COUNT_TTL_MS) return cached.units;
    const units = billableUnits(await propertiesRef(db, uid).select('units').get());
    if (unitCounts.size >= MAX_CACHED_ACCOUNTS) unitCounts.clear();
    unitCounts.set(uid, { units, at: Date.now() });
    return units;
}

/**
 * Takes `quantity` from this month's allowance before anything is sent, inside
 * a transaction so that parallel sends cannot overspend it. Call release() if
 * the send fails. Admin accounts are counted but never limited.
 *
 * Units are recounted (at most once a minute) because property records can
 * change after payment. An account with more units than it paid for cannot send
 * until its plan matches. The count is read outside the transaction, so a send
 * neither reads nor locks every property record.
 */
export async function reserveUsage(uid: string, key: MeteredKey, quantity: number): Promise<Reservation> {
    const db = getAdminDb();
    const unitCount = unitsForSending(db, uid);
    // Settled here so a failed count surfaces inside the transaction, not as an unhandled rejection.
    unitCount.catch(() => undefined);

    const outcome = await db.runTransaction(async (tx) => {
        const [userSnapshot, billingSnapshot] = await Promise.all([
            tx.get(db.collection('users').doc(uid)),
            tx.get(billingProfileRef(db, uid)),
        ]);
        const user = userSnapshot.data();
        const ref = db.collection(USAGE).doc(`${uid}_${periodKey(user?.subscription_status)}`);
        const usage = await tx.get(ref);

        const used = Number(usage.data()?.[key] ?? 0);
        const billing = billingSnapshot.data() as Partial<BillingProfile> | undefined;
        const limit = allowancesFor(user, billing)[key];

        if (user?.role !== 'ADMIN') {
            const units = await unitCount;
            if (billing?.units && units > billing.units) {
                return `Your account has ${units} units and your plan covers ${billing.units}. Update your plan on the Billing page to keep sending.`;
            }

            if (used + quantity > limit) {
                return `You have used ${used} of your ${limit} ${key === 'sms' ? 'SMS' : 'emails'} this month. Add more on the Billing page.`;
            }
        }

        tx.set(ref, { [key]: used + quantity, uid }, { merge: true });
        return ref;
    });

    if (typeof outcome === 'string') return { allowed: false, message: outcome };
    const usageRef = outcome;

    return {
        allowed: true,
        release: async (unused = quantity) => {
            await db.runTransaction(async (tx) => {
                const current = await tx.get(usageRef);
                const remaining = Math.max(0, Number(current.data()?.[key] ?? 0) - unused);
                tx.set(usageRef, { [key]: remaining }, { merge: true });
            });
        },
    };
}

/** Adds up the units across a user's properties. Always fresh: used for pricing. */
export async function countUserUnits(db: Firestore, uid: string): Promise<number> {
    return billableUnits(await propertiesRef(db, uid).select('units').get());
}

export async function getBillingSummary(uid: string) {
    const db = getAdminDb();
    const [userSnapshot, billingSnapshot, actualUnits] = await Promise.all([
        db.collection('users').doc(uid).get(),
        billingProfileRef(db, uid).get(),
        countUserUnits(db, uid),
    ]);
    const user = userSnapshot.data();
    const billing = billingSnapshot.data() as BillingProfile | undefined;
    const usage = await db.collection(USAGE).doc(`${uid}_${periodKey(user?.subscription_status)}`).get();

    return {
        plan: billing
            ? { tier: billing.tier, units: billing.units, sms: billing.sms, email: billing.email, cycle: billing.cycle }
            : null,
        allowances: allowancesFor(user, billing),
        used: { sms: Number(usage.data()?.sms ?? 0), email: Number(usage.data()?.email ?? 0) },
        actualUnits,
        /** The most units the account may hold before paying for more; null for no limit. */
        unitLimit: unitLimitFor(user, billing?.units),
        // For display only. The server checks planIncludes again before any feature runs.
        features: { qrCodes: planIncludes(planAccess(user, billing?.tier), 'qrCodes') },
    };
}

export type BillingSummary = Awaited<ReturnType<typeof getBillingSummary>>;
