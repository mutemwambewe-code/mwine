// Server-only. Never import this from a 'use server' file's exports or from client code.

import type { Firestore } from 'firebase-admin/firestore';
import { escapeHtml } from '@/lib/html';
import { smsParts } from '@/lib/pricing';
import { sendEmail } from '@/lib/resend';
import { sendSmsMessage } from '@/lib/sms';
import type { MessageLog } from '@/lib/types';
import { reserveUsage } from '@/lib/usage';
import { EMAIL_SUBJECTS, type AutomationKind } from './settings';

/** Maps a provider's SMS id to the log it belongs to, so delivery reports can find it. */
const SMS_LOOKUP = 'sms_messages';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type TenantContact = { id: string; name: string; phone?: string; email?: string; property?: string };

export type ChannelOutcome = { channel: 'sms' | 'email'; sent: boolean; reason?: string; limited?: boolean };

export function newLogId(): string {
    return `auto_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/** Records which account and log an SMS belongs to. Server-only collection. */
export async function recordSmsLookup(db: Firestore, providerId: string | undefined, uid: string, logId: string) {
    if (!providerId || providerId.includes('/')) return;
    await db.collection(SMS_LOOKUP).doc(providerId).set({ uid, logId, createdAt: new Date().toISOString() });
}

export async function findSmsLookup(db: Firestore, providerId: string): Promise<{ uid: string; logId: string } | null> {
    if (!providerId || providerId.includes('/')) return null;
    const snapshot = await db.collection(SMS_LOOKUP).doc(providerId).get();
    const data = snapshot.data();
    return data?.uid && data?.logId ? { uid: data.uid, logId: data.logId } : null;
}

export function tenantMessageEmailHtml(text: string, heading: string): string {
    const paragraphs = escapeHtml(text)
        .split('\n')
        .map((line) => `<p style="margin:0 0 12px 0;">${line}</p>`)
        .join('');

    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:#00144A;color:#ffffff;padding:20px 24px;font-size:18px;font-weight:700;">${escapeHtml(heading)}</div>
    <div style="padding:24px;font-size:15px;line-height:1.6;">${paragraphs}</div>
    <div style="padding:16px 24px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">Sent by your property manager using Assetta.</div>
  </div>
</body></html>`;
}

/**
 * Sends one message to a tenant on each requested channel they can receive,
 * taking each send from the account's allowance first and logging the result.
 */
export async function deliverToTenant(options: {
    db: Firestore;
    uid: string;
    tenant: TenantContact;
    kind: AutomationKind;
    text: string;
    channels: { sms: boolean; email: boolean };
    replyTo?: string;
    automationKey: string;
}): Promise<ChannelOutcome[]> {
    const { db, uid, tenant, kind, text, channels, replyTo, automationKey } = options;
    const logs = db.collection('users').doc(uid).collection('messagelogs');
    const outcomes: ChannelOutcome[] = [];

    const writeLog = async (logId: string, method: MessageLog['method'], status: string, providerId?: string) => {
        const log: MessageLog = {
            id: logId,
            tenantId: tenant.id,
            tenantName: tenant.name,
            message: text,
            date: new Date().toISOString(),
            method,
            direction: 'outgoing',
            status,
            source: 'automation',
            kind,
            ...(providerId ? { providerId } : {}),
        };
        await logs.doc(logId).set({ ...log, automationKey });
    };

    if (channels.sms && tenant.phone) {
        const reservation = await reserveUsage(uid, 'sms', smsParts(text));
        if (!reservation.allowed) {
            outcomes.push({ channel: 'sms', sent: false, reason: reservation.message, limited: true });
        } else {
            const result = await sendSmsMessage([tenant.phone], text);
            const logId = newLogId();
            if (result.success) {
                const providerId = result.response?.SMSMessageData?.Recipients?.[0]?.messageId;
                await writeLog(logId, 'SMS', 'Sent', providerId);
                await recordSmsLookup(db, providerId, uid, logId);
                outcomes.push({ channel: 'sms', sent: true });
            } else {
                await reservation.release();
                await writeLog(logId, 'SMS', `Failed: ${result.message}`);
                outcomes.push({ channel: 'sms', sent: false, reason: result.message });
            }
        }
    }

    const email = tenant.email?.trim();
    if (channels.email && email && EMAIL_PATTERN.test(email)) {
        const reservation = await reserveUsage(uid, 'email', 1);
        if (!reservation.allowed) {
            outcomes.push({ channel: 'email', sent: false, reason: reservation.message, limited: true });
        } else {
            const subject = tenant.property ? `${EMAIL_SUBJECTS[kind]}: ${tenant.property}` : EMAIL_SUBJECTS[kind];
            const result = await sendEmail({
                to: [email],
                subject,
                html: tenantMessageEmailHtml(text, EMAIL_SUBJECTS[kind]),
                ...(replyTo ? { replyTo } : {}),
            });
            const logId = newLogId();
            if (result.success) {
                await writeLog(logId, 'Email', 'Sent', result.data?.id);
                outcomes.push({ channel: 'email', sent: true });
            } else {
                await reservation.release();
                await writeLog(logId, 'Email', `Failed: ${result.message}`);
                outcomes.push({ channel: 'email', sent: false, reason: result.message });
            }
        }
    }

    return outcomes;
}
