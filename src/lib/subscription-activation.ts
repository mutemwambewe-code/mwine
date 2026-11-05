import type { Firestore } from 'firebase-admin/firestore';

/**
 * Lowest amount that may activate a subscription. This is a floor, not a price:
 * the app currently charges K350 on /billing and K150 in the Settings paywall,
 * so it matches the lower of the two until those are reconciled.
 */
export const MIN_SUBSCRIPTION_AMOUNT_ZMW = 150;

const SUBSCRIPTION_DAYS = 30;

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

export function isSufficientPayment(payment: ConfirmedPayment): boolean {
    const amount = Number(payment.amount);
    return (
        Number.isFinite(amount) &&
        amount >= MIN_SUBSCRIPTION_AMOUNT_ZMW &&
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

        if (!isSufficientPayment(payment)) {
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

        const endDate = new Date(now);
        endDate.setDate(endDate.getDate() + SUBSCRIPTION_DAYS);
        const endIso = endDate.toISOString();

        const userRef = db.collection('users').doc(userId);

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
                current_period_end: endIso,
                subscriptionEndDate: endIso,
                updatedAt: nowIso,
            },
            { merge: true }
        );
        tx.set(userRef.collection('subscriptions').doc(), {
            status: 'active',
            plan: 'pro',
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
