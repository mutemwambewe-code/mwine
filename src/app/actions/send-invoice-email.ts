'use server';

import type { Invoice } from '@/lib/types';
import { getAdminDb } from '@/lib/firebase-admin';
import { getResendClient, getFromEmailAddress, generateInvoiceEmailHTML, isResendConfigured, sendResendEmailWithFallback } from '@/lib/resend';
import { getSubscribedUid } from '@/lib/server-auth';
import { reserveUsage } from '@/lib/usage';

const MAX_BULK_EMAILS = 500;
const NOT_AUTHORISED_MESSAGE = 'You can only email invoices to your own tenants, on an active subscription.';

function normaliseEmail(email: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

/**
 * Confirms the caller has an active subscription and that every address is the
 * one on file for that invoice's tenant, in the caller's own account. Without
 * this, these actions could send email from Assetta to any address. Returns the
 * caller's UID when the send may go ahead.
 */
async function canEmailRecipients(
  idToken: string,
  recipients: { invoice: Invoice; tenantEmail: string }[]
): Promise<string | null> {
  const uid = await getSubscribedUid(idToken);
  if (!uid) return null;

  try {
    const db = getAdminDb();
    const tenants = db.collection('users').doc(uid).collection('tenants');
    const snapshots = await db.getAll(...recipients.map((r) => tenants.doc(r.invoice.tenantId)));

    const allOnFile = snapshots.every((snapshot, index) => {
      const onFile = normaliseEmail(snapshot.data()?.email);
      return onFile !== '' && onFile === normaliseEmail(recipients[index].tenantEmail);
    });
    return allOnFile ? uid : null;
  } catch (error) {
    console.error('[Resend Action] Recipient check failed:', error);
    return null;
  }
}

export interface SendEmailResponse {
  success: boolean;
  message: string;
  emailId?: string;
  resendConfigured?: boolean;
}

export interface BulkSendEmailItem {
  invoice: Invoice;
  tenantEmail: string;
  customSubject?: string;
  customNotes?: string;
}

export interface BulkSendEmailResponse {
  success: boolean;
  totalCount: number;
  successCount: number;
  failCount: number;
  message: string;
  details?: { tenantEmail: string; status: 'sent' | 'failed'; error?: string; id?: string }[];
  resendConfigured: boolean;
}

/**
 * Sends a single invoice email via Resend API
 */
export async function sendInvoiceEmail(
  idToken: string,
  invoice: Invoice,
  tenantEmail: string,
  customSubject?: string,
  customNotes?: string
): Promise<SendEmailResponse> {
  if (!tenantEmail || !tenantEmail.trim()) {
    return {
      success: false,
      message: 'Tenant email address is missing or invalid.',
      resendConfigured: isResendConfigured(),
    };
  }

  const uid = await canEmailRecipients(idToken, [{ invoice, tenantEmail }]);
  if (!uid) {
    return { success: false, message: NOT_AUTHORISED_MESSAGE, resendConfigured: isResendConfigured() };
  }

  const reservation = await reserveUsage(uid, 'email', 1);
  if (!reservation.allowed) {
    return { success: false, message: reservation.message, resendConfigured: isResendConfigured() };
  }

  const subject = customSubject || `Invoice #${invoice.id.slice(0, 8)} from Assetta for ${invoice.propertyName}`;
  const html = generateInvoiceEmailHTML(invoice, tenantEmail, customNotes);

  const res = await sendResendEmailWithFallback({
    to: [tenantEmail.trim()],
    subject,
    html,
  });
  if (!res.success) await reservation.release();

  return {
    success: res.success,
    message: res.message,
    emailId: res.data?.id,
    resendConfigured: res.resendConfigured,
  };
}

/**
 * Sends a batch/bulk set of invoice emails via Resend Batch API (resend.batch.send)
 */
export async function sendBulkInvoiceEmails(
  idToken: string,
  items: BulkSendEmailItem[]
): Promise<BulkSendEmailResponse> {
  if (!items || items.length === 0) {
    return {
      success: false,
      totalCount: 0,
      successCount: 0,
      failCount: 0,
      message: 'No email items provided.',
      resendConfigured: isResendConfigured(),
    };
  }

  const uid = items.length > MAX_BULK_EMAILS ? null : await canEmailRecipients(idToken, items);
  if (!uid) {
    return {
      success: false,
      totalCount: items.length,
      successCount: 0,
      failCount: items.length,
      message: NOT_AUTHORISED_MESSAGE,
      resendConfigured: isResendConfigured(),
    };
  }

  if (!isResendConfigured()) {
    console.warn('[Resend Action] RESEND_API_KEY is missing for bulk email sending.');
    return {
      success: false,
      totalCount: items.length,
      successCount: 0,
      failCount: items.length,
      message: 'RESEND_API_KEY is not configured in environment variables. Please set RESEND_API_KEY in server environment settings.',
      resendConfigured: false,
    };
  }

  const reservation = await reserveUsage(uid, 'email', items.length);
  if (!reservation.allowed) {
    return {
      success: false,
      totalCount: items.length,
      successCount: 0,
      failCount: items.length,
      message: reservation.message,
      resendConfigured: true,
    };
  }

  try {
    const resend = getResendClient();
    let from = getFromEmailAddress();

    const buildPayloads = (fromAddress: string) =>
      items.map((item) => ({
        item,
        payload: {
          from: fromAddress,
          to: [item.tenantEmail.trim()],
          subject: item.customSubject || `Invoice from Assetta for ${item.invoice.propertyName}`,
          html: generateInvoiceEmailHTML(item.invoice, item.tenantEmail, item.customNotes),
        },
      }));

    let preparedItems = buildPayloads(from);

    // Chunk requests into batches of max 100 items as required by Resend Batch API
    const BATCH_SIZE = 100;
    const details: { tenantEmail: string; status: 'sent' | 'failed'; error?: string; id?: string }[] = [];
    let overallSuccessCount = 0;
    let overallFailCount = 0;

    for (let i = 0; i < preparedItems.length; i += BATCH_SIZE) {
      const batchSlice = preparedItems.slice(i, i + BATCH_SIZE);
      let batchPayloads = batchSlice.map((b) => b.payload);

      console.log(`[Resend Action] Executing resend.batch.send for items ${i + 1} to ${i + batchSlice.length}`);

      let { data, error } = await resend.batch.send(batchPayloads);

      // Retry with fallback onboarding address if domain verification error occurs
      if (
        error &&
        !from.includes('onboarding@resend.dev') &&
        (error.message?.toLowerCase().includes('domain') ||
          error.message?.toLowerCase().includes('verify') ||
          error.message?.toLowerCase().includes('not verified') ||
          error.message?.toLowerCase().includes('resend.dev'))
      ) {
        const fallbackFrom = 'Assetta Reminders <onboarding@resend.dev>';
        console.warn(`[Resend Action] Batch send failed with primary from="${from}". Retrying batch with "${fallbackFrom}"...`);
        const fallbackSlice = buildPayloads(fallbackFrom).slice(i, i + BATCH_SIZE);
        const fallbackRes = await resend.batch.send(fallbackSlice.map((b) => b.payload));
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error) {
        console.error('[Resend Action] Batch send failed with error:', error);
        batchSlice.forEach((b) => {
          overallFailCount++;
          details.push({
            tenantEmail: b.item.tenantEmail,
            status: 'failed',
            error: error.message,
          });
        });
      } else if (data && data.data) {
        data.data.forEach((res, idx) => {
          const tenantEmail = batchSlice[idx].item.tenantEmail;
          if (res.id) {
            overallSuccessCount++;
            details.push({
              tenantEmail,
              status: 'sent',
              id: res.id,
            });
          } else {
            overallFailCount++;
            details.push({
              tenantEmail,
              status: 'failed',
              error: 'Failed to obtain email dispatch ID',
            });
          }
        });
      }
    }

    if (overallFailCount > 0) await reservation.release(overallFailCount);

    const success = overallFailCount === 0;
    const message = success
      ? `Successfully sent ${overallSuccessCount} invoice email(s) via Resend.`
      : `Bulk email complete: ${overallSuccessCount} sent, ${overallFailCount} failed.`;

    return {
      success,
      totalCount: items.length,
      successCount: overallSuccessCount,
      failCount: overallFailCount,
      message,
      details,
      resendConfigured: true,
    };
  } catch (error: any) {
    console.error('[Resend Action] Unhandled exception in sendBulkInvoiceEmails:', error);
    await reservation.release();
    return {
      success: false,
      totalCount: items.length,
      successCount: 0,
      failCount: items.length,
      message: `Bulk email failed: ${error?.message || 'Unknown error'}`,
      resendConfigured: isResendConfigured(),
    };
  }
}
