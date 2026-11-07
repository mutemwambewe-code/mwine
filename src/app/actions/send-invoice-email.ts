'use server';

import type { Invoice } from '@/lib/types';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateInvoiceEmailHTML, isResendConfigured, sendEmail, sendEmailBatch } from '@/lib/resend';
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
 * Sends a single invoice email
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

  const res = await sendEmail({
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
 * Sends a bulk set of invoice emails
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
    const results = await sendEmailBatch(
      items.map((item) => ({
        to: [item.tenantEmail.trim()],
        subject: item.customSubject || `Invoice from Assetta for ${item.invoice.propertyName}`,
        html: generateInvoiceEmailHTML(item.invoice, item.tenantEmail, item.customNotes),
      }))
    );

    const details = results.map((result, index) => ({
      tenantEmail: items[index].tenantEmail,
      status: result.id ? ('sent' as const) : ('failed' as const),
      id: result.id,
      error: result.error,
    }));
    const overallSuccessCount = details.filter((detail) => detail.status === 'sent').length;
    const overallFailCount = details.length - overallSuccessCount;

    if (overallFailCount > 0) await reservation.release(overallFailCount);

    const success = overallFailCount === 0;
    const message = success
      ? `Successfully sent ${overallSuccessCount} invoice email(s).`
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
