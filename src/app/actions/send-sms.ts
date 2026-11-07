'use server';

import { getAdminDb } from '@/lib/firebase-admin';
import { getSubscribedUid } from '@/lib/server-auth';
import { smsParts } from '@/lib/pricing';
import { sendSmsMessage, type SmsResult } from '@/lib/sms';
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

  const tenant = await getAdminDb().collection('users').doc(uid).collection('tenants').doc(tenantId).get();
  const phone = tenant.data()?.phone;
  if (!phone) {
    return { success: false, message: 'Tenant not found.' };
  }

  // A tenant's first SMS carries the data-rights notice (Data Protection Act, s61(5)).
  const notified = Boolean(tenant.data()?.privacyNoticeSentAt);
  const text = withFirstSmsNotice(message, notified);

  const reservation = await reserveUsage(uid, 'sms', smsParts(text));
  if (!reservation.allowed) {
    return { success: false, message: reservation.message };
  }

  const result = await sendSmsMessage([phone], text);
  if (!result.success) {
    await reservation.release();
    return result;
  }

  const db = getAdminDb();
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
