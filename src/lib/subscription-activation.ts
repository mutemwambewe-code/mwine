import type { Firestore } from 'firebase-admin/firestore';
import { parsePlan, toNgwee } from '@/lib/pricing';
import { billingProfileRef } from '@/lib/usage';

const MONTHLY_DAYS = 30;
const YEARLY_DAYS = 365;

/**
 * Payment records from before server-side quotes have no plan, and their amount
 * was chosen by the client, so they must still meet the old minimum price.
 */
const LEGACY_MIN_AMOUNT_ZMW = 150;

export type ActivationOutcome =
    | 'activated'
    | 'already_activated'
    | 'not_found'
    | 'no_user'
    | 'underpaid';

export type ConfirmedPayment = {
    amount: unknown;
    currency: unknown;
    providerId?: string | null;
};

/** Compares, in ngwee, what Lenco confirmed with the amount quoted at initiation. */
export function isSufficientPayment(payment: ConfirmedPayment, quotedAmount: unknown, hasPlan: boolean): boolean {
    const paid = toNgwee(Number(payment.amount));
    const quoted = toNgwee(hasPlan ? Number(quotedAmount) : Math.max(Number(quotedAmount), LEGACY_MIN_AMOUNT_ZMW));
    return (
        Number.isFinite(paid) &&
        Number.isFinite(quoted) &&
        quoted > 0 &&
        paid >= quoted &&
        payment.currency === 'ZMW'
    );
}

/**
 * Activates a subscription for a payment Lenco has confirmed as successful.
 *
 * Runs in a transaction so that each payment activates at most once, however
 * many times the webhook and the verify route see it. A payment already marked
 * successful counts as used, which also covers records from before activatedAt
 * existed.
 */
export async function activateSubscriptionForPayment(
    db: Firestore,
    reference: string,
    payment: ConfirmedPayment
): Promise<ActivationOutcome> {
    const paymentRef = db.collection('payments').doc(reference);

    return db.runTransaction(async (tx): Promise<ActivationOutcome> => {
        const snapshot = await tx.get(paymentRef);
        if (!snapshot.exists) return 'not_found';

        const record = snapshot.data();
        if (record?.activatedAt || record?.status === 'successful') {
            return 'already_activated';
        }

        const now = new Date();
        const nowIso = now.toISOString();

        const plan = parsePlan(record?.plan);

        if (!isSufficientPayment(payment, record?.amount, plan !== null)) {
            tx.update(paymentRef, {
                status: 'rejected',
                error: 'Paid amount or currency does not match the subscription price',
                paidAmount: String(payment.amount),
                paidCurrency: String(payment.currency),
                updatedAt: nowIso,
            });
            return 'underpaid';
        }

        const userId = record?.userId;
        if (!userId || userId === 'unknown') return 'no_user';

        const userRef = db.collection('users').doc(userId);
        const user = await tx.get(userRef);

        // Paying early adds to the time left, so nobody loses days they paid for.
        const currentEnd = new Date(user.data()?.current_period_end ?? 0);
        const endDate = currentEnd > now ? currentEnd : new Date(now);
        endDate.setDate(endDate.getDate() + (plan?.cycle === 'yearly' ? YEARLY_DAYS : MONTHLY_DAYS));
        const endIso = endDate.toISOString();

        tx.update(paymentRef, {
            status: 'successful',
            providerReference: payment.providerId ?? null,
            activatedAt: nowIso,
            updatedAt: nowIso,
        });
        tx.set(
            userRef,
            {
                subscription_status: 'ACTIVE',
                subscriptionStatus: 'ACTIVE',
                plan: plan?.cycle ?? 'monthly',
                current_period_end: endIso,
                subscriptionEndDate: endIso,
                updatedAt: nowIso,
            },
            { merge: true }
        );
        if (plan) {
            tx.set(billingProfileRef(db, userId), { ...plan, updatedAt: nowIso });
        }
        tx.set(userRef.collection('subscriptions').doc(), {
            status: 'active',
            plan: plan?.cycle ?? 'monthly',
            currentPeriodStart: nowIso,
            currentPeriodEnd: endIso,
            providerId: payment.providerId ?? null,
            reference,
            amount: payment.amount,
            currency: payment.currency,
            createdAt: nowIso,
        });

        return 'activated';
    });
}
