'use server';

import { differenceInCalendarDays, parseISO, startOfDay } from 'date-fns';
import { deliverToTenant } from '@/lib/automation/deliver';
import { composeMessage, formatAmount, formatLongDate, type AutomationSettings } from '@/lib/automation/settings';
import { formatUnitReference, propertyVocabulary } from '@/lib/property-vocabulary';
import { claimSend, loadAutomationSettings, storeAutomationSettings, verifiedOwnerEmail } from '@/lib/automation/store';
import { getAdminDb } from '@/lib/firebase-admin';
import { lusakaToday } from '@/lib/rent';
import { getSubscribedUid, verifyIdToken } from '@/lib/server-auth';
import type { Payment, Property, Tenant } from '@/lib/types';

/** Receipts are only sent for recent payments, so logging old history sends nothing. */
const RECEIPT_WINDOW_DAYS = 14;

export type AutomationSettingsResponse =
    | { ok: true; settings: AutomationSettings; saved: boolean; scheduled: boolean; ownerEmail: string | null }
    | { ok: false; message: string };

export async function getAutomationSettings(idToken: string): Promise<AutomationSettingsResponse> {
    const decoded = await verifyIdToken(idToken);
    if (!decoded) return { ok: false, message: 'Please sign in again.' };

    const { settings, saved } = await loadAutomationSettings(getAdminDb(), decoded.uid);
    return {
        ok: true,
        settings,
        saved,
        scheduled: Boolean(process.env.CRON_SECRET),
        ownerEmail: (await verifiedOwnerEmail(decoded.uid)) ?? null,
    };
}

export async function saveAutomationSettings(
    idToken: string,
    input: unknown
): Promise<{ ok: true; settings: AutomationSettings } | { ok: false; message: string }> {
    const uid = await getSubscribedUid(idToken);
    if (!uid) return { ok: false, message: 'You need an active subscription to change automations.' };

    const settings = await storeAutomationSettings(getAdminDb(), uid, input);
    return { ok: true, settings };
}

export type ReceiptResponse = { sent: boolean; message: string };

/**
 * Sends a receipt for a payment already saved on the tenant's record. The amount
 * and date are read from the server copy, never taken from the client.
 */
export async function sendPaymentReceipt(idToken: string, tenantId: string, paymentId: string): Promise<ReceiptResponse> {
    const uid = await getSubscribedUid(idToken);
    if (!uid) return { sent: false, message: 'You need an active subscription to send receipts.' };

    if (typeof tenantId !== 'string' || !tenantId || tenantId.includes('/') || typeof paymentId !== 'string' || !paymentId || paymentId.includes('/')) {
        return { sent: false, message: 'Payment not found.' };
    }

    const db = getAdminDb();
    const { settings } = await loadAutomationSettings(db, uid);
    if (!settings.paymentReceipts.enabled) return { sent: false, message: 'Automatic receipts are off.' };

    const snapshot = await db.collection('users').doc(uid).collection('tenants').doc(tenantId).get();
    const tenant = snapshot.exists ? ({ ...(snapshot.data() as Tenant), id: snapshot.id }) : null;
    const payment = tenant?.paymentHistory?.find((entry: Payment) => entry.id === paymentId);
    if (!tenant || !payment || !(Number(payment.amount) > 0)) return { sent: false, message: 'Payment not found.' };
    if (tenant.remindersPaused) return { sent: false, message: 'Automatic messages are paused for this tenant.' };

    const paidOn = startOfDay(parseISO(payment.date));
    const age = differenceInCalendarDays(lusakaToday(), paidOn);
    if (Number.isNaN(age) || age < -1 || age > RECEIPT_WINDOW_DAYS) {
        return { sent: false, message: `Receipts are only sent for payments made in the last ${RECEIPT_WINDOW_DAYS} days.` };
    }

    const claim = await claimSend(db, uid, tenant.id, `receipt:${paymentId}`);
    if (!claim) return { sent: false, message: 'A receipt was already sent for this payment.' };

    let property: Property | undefined;
    if (tenant.propertyId) {
        const propSnap = await db.collection('users').doc(uid).collection('properties').doc(tenant.propertyId).get();
        if (propSnap.exists) property = { ...(propSnap.data() as Property), id: propSnap.id };
    }
    const unit = String(tenant.unit ?? '');
    const vocab = propertyVocabulary(property);

    const text = composeMessage(settings, 'payment_receipt', {
        name: tenant.name,
        property: tenant.property,
        unit,
        unit_type: vocab.unitSingular,
        unit_ref: formatUnitReference(unit, vocab),
        amount: formatAmount(Number(payment.amount)),
        payment_date: formatLongDate(paidOn),
    });

    const outcomes = await deliverToTenant({
        db,
        uid,
        tenant,
        kind: 'payment_receipt',
        text,
        channels: settings.channels,
        replyTo: await verifiedOwnerEmail(uid),
        automationKey: `${tenant.id}|receipt:${paymentId}`,
    });

    const delivered = outcomes.filter((outcome) => outcome.sent);
    if (delivered.length === 0) {
        await claim.delete();
        return { sent: false, message: outcomes[0]?.reason ?? 'This tenant has no phone number or email address on file.' };
    }

    await claim.update({ status: 'sent', channels: delivered.map((o) => o.channel), sentAt: new Date().toISOString() });
    const by = delivered.map((o) => (o.channel === 'sms' ? 'SMS' : 'email')).join(' and ');
    return { sent: true, message: `Receipt sent to ${tenant.name} by ${by}.` };
}
