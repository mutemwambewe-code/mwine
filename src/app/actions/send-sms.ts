'use server';

import { getAdminDb } from '@/lib/firebase-admin';
import { Timestamp } from 'firebase-admin/firestore';
import { getSubscribedUid } from '@/lib/server-auth';
import { smsParts } from '@/lib/pricing';
import { sendSmsMessage, type SmsResult } from '@/lib/sms';
import type { SenderIdRequestRecord } from '@/lib/sms-sender-id';
import { QR_RECORD_RETENTION_DAYS } from '@/lib/qr/shared';
import { reserveUsage } from '@/lib/usage';
import { markSmsNoticeSent, recordSmsLookup } from '@/lib/automation/deliver';
import { withFirstSmsNotice } from '@/lib/legal/notices';
import { recordSmsContact } from '@/lib/sms-routing';

const MAX_MESSAGE_LENGTH = 1600;

/**
 * Sends an SMS to one of the signed-in user's own tenants. The phone number is
 * read from the tenant record on the server, never taken from the client, and
 * the account must have an active subscription, so this cannot be used to send
 * messages to arbitrary numbers.
 *
 * `logId` is the caller's message log entry, so delivery reports can update it.
 */
export async function sendTenantSms(idToken: string, tenantId: string, message: string, logId?: string): Promise<SmsResult> {
  const uid = await getSubscribedUid(idToken);
  if (!uid) {
    return { success: false, message: 'You need an active subscription to send SMS messages.' };
  }

  if (typeof message !== 'string' || !message.trim() || message.length > MAX_MESSAGE_LENGTH) {
    return { success: false, message: `Messages must be between 1 and ${MAX_MESSAGE_LENGTH} characters.` };
  }

  if (typeof tenantId !== 'string' || !tenantId || tenantId.includes('/')) {
    return { success: false, message: 'Tenant not found.' };
  }

  const db = getAdminDb();
  const [tenant, senderReq] = await Promise.all([
    db.collection('users').doc(uid).collection('tenants').doc(tenantId).get(),
    db.collection('sender_id_requests').doc(uid).get(),
  ]);
  const phone = tenant.data()?.phone;
  if (!phone) {
    return { success: false, message: 'Tenant not found.' };
  }

  const senderData = senderReq.exists ? (senderReq.data() as SenderIdRequestRecord) : null;
  const customSenderId =
    senderData?.status === 'approved' && senderData.approvedSenderId ? senderData.approvedSenderId : null;

  // A tenant's first SMS carries the data-rights notice (Data Protection Act, s61(5)).
  const notified = Boolean(tenant.data()?.privacyNoticeSentAt);
  const text = withFirstSmsNotice(message, notified);

  const reservation = await reserveUsage(uid, 'sms', smsParts(text));
  if (!reservation.allowed) {
    return { success: false, message: reservation.message };
  }

  const result = await sendSmsMessage([phone], text, { customSenderId });
  if (!result.success) {
    // Reliability fallback: if Africa's Talking is unreachable, queue the SMS for automatic retry.
    if (result.transientFailure) {
      const now = Date.now();
      await db.collection('sms_queue').add({
        uid,
        tenantId,
        to: phone,
        text,
        customSenderId,
        logId: typeof logId === 'string' && /^[\w-]{1,100}$/.test(logId) ? logId : null,
        notifiedBeforeSend: notified,
        status: 'queued',
        attempts: 1,
        lastError: result.message,
        createdAt: new Date(now).toISOString(),
        expireAt: Timestamp.fromMillis(now + QR_RECORD_RETENTION_DAYS * 24 * 60 * 60 * 1000),
      });
      return {
        success: true,
        queued: true,
        message: "Africa's Talking is temporarily unavailable — your SMS has been queued and will send automatically once service recovers.",
      };
    }
    await reservation.release();
    return result;
  }
  const providerId = result.response?.SMSMessageData?.Recipients?.[0]?.messageId;
  await Promise.all([
    notified
      ? Promise.resolve()
      : markSmsNoticeSent(db, uid, tenantId).catch((error) => console.error('[SMS] Could not record the rights notice:', error)),
    // Lets a reply from this number find its way back to this account.
    recordSmsContact(db, phone, uid, tenantId),
    typeof logId === 'string' && /^[\w-]{1,100}$/.test(logId)
      ? recordSmsLookup(db, providerId, uid, logId).catch((error) => console.error('[SMS] Could not record delivery lookup:', error))
      : Promise.resolve(),
  ]);
  return result;
}
