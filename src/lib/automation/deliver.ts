// Server-only. Never import this from a 'use server' file's exports or from client code.

import type { Firestore } from 'firebase-admin/firestore';
import { escapeHtml } from '@/lib/html';
import { documentUrl, getLandlordIdentity, newDocumentToken, saveDocuments, type LandlordIdentity } from '@/lib/documents/store';
import { emailParagraphs, renderEmail } from '@/lib/email/layout';
import { recordSmsContact } from '@/lib/sms-routing';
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

export function tenantMessageEmailHtml(
    text: string,
    heading: string,
    options: { senderName?: string; property?: string; pdfUrl?: string; canReply?: boolean } = {}
): string {
    const { senderName, property, pdfUrl, canReply } = options;
    const from = senderName ? escapeHtml(senderName) : 'your property manager';
    return renderEmail({
        preheader: text.slice(0, 120),
        eyebrow: senderName ? `From ${senderName}` : undefined,
        heading,
        subheading: property,
        bodyHtml: `${emailParagraphs(text)}${pdfUrl ? '<p style="margin:12px 0 6px 0;">Keep a copy of this message for your records:</p>' : ''}`,
        action: pdfUrl ? { label: 'Download PDF copy', href: pdfUrl } : undefined,
        footerHtml: canReply ? `Reply to this email to reach ${from}.` : `Sent by ${from} using Assetta.`,
    });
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
    /** The landlord's name, read once per account. Looked up here if missing. */
    sender?: LandlordIdentity;
}): Promise<ChannelOutcome[]> {
    const { db, uid, tenant, kind, text, channels, replyTo, automationKey, sender } = options;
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
                // Independent writes, so they go together. The SMS has already gone,
                // so a failed record is logged rather than thrown: throwing here would
                // leave the automation claim stuck and the message never marked sent.
                const records = await Promise.allSettled([
                    writeLog(logId, 'SMS', 'Sent', providerId),
                    recordSmsLookup(db, providerId, uid, logId),
                    recordSmsContact(db, tenant.phone, uid, tenant.id),
                ]);
                records
                    .filter((record) => record.status === 'rejected')
                    .forEach((record) => console.error('[Automations] Could not record a sent SMS:', (record as PromiseRejectedResult).reason));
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

            // Keep a copy the tenant can download as a PDF from the email. Neither
            // call throws, so the reservation above is always released on failure.
            const identity = sender ?? (await getLandlordIdentity(db, uid));
            const token = newDocumentToken();
            const saved = await saveDocuments(db, [
                {
                    token,
                    record: {
                        uid,
                        kind: 'message',
                        createdAt: new Date().toISOString(),
                        data: {
                            title: EMAIL_SUBJECTS[kind],
                            body: text,
                            recipientName: tenant.name,
                            property: tenant.property,
                            senderName: identity.name,
                            sentAt: new Date().toISOString(),
                        },
                    },
                },
            ]);

            const result = await sendEmail({
                to: [email],
                subject,
                html: tenantMessageEmailHtml(text, EMAIL_SUBJECTS[kind], {
                    senderName: identity.name,
                    property: tenant.property,
                    pdfUrl: saved ? documentUrl(token) : undefined,
                    canReply: Boolean(replyTo),
                }),
                ...(replyTo ? { replyTo } : {}),
            });
            const logId = newLogId();
            const logQuietly = (status: string, providerId?: string) =>
                writeLog(logId, 'Email', status, providerId).catch((error) =>
                    console.error('[Automations] Could not log an email:', error)
                );
            if (result.success) {
                await logQuietly('Sent', result.data?.id);
                outcomes.push({ channel: 'email', sent: true });
            } else {
                await reservation.release();
                await logQuietly(`Failed: ${result.message}`);
                outcomes.push({ channel: 'email', sent: false, reason: result.message });
            }
        }
    }

    return outcomes;
}
