'use server';

import type { Invoice } from '@/lib/types';
import { getAdminDb } from '@/lib/firebase-admin';
import { isResendConfigured, sendEmail, sendEmailBatch, type EmailMessage } from '@/lib/resend';
import { getSubscribedUid } from '@/lib/server-auth';
import { reserveUsage } from '@/lib/usage';
import {
  documentUrl,
  getLandlordIdentity,
  newDocumentToken,
  saveDocuments,
  type LandlordIdentity,
  type StoredDocument,
} from '@/lib/documents/store';
import { invoiceEmailHtml } from '@/lib/email/invoice-email';
import { activeInvoiceBranding, sanitizeInvoiceBranding } from '@/lib/invoice-branding';
import type { InvoiceDocument } from '@/lib/pdf/documents';
import { invoiceNumber } from '@/lib/rent-payment-details';

const MAX_BULK_EMAILS = 500;
const NOT_AUTHORISED_MESSAGE = 'You can only email invoices to your own tenants, on an active subscription.';
const DOC_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

type Recipient = { invoice: Invoice; tenantEmail: string };
type SavedInvoice = InvoiceDocument['invoice'];

function normaliseEmail(email: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** A bounded copy of a stored invoice, which is what gets emailed and kept. */
function toSavedInvoice(id: string, data: Record<string, any>): SavedInvoice {
  const items = Array.isArray(data.items) ? data.items.slice(0, 50) : [];
  return {
    id,
    issueDate: text(data.issueDate, 40),
    dueDate: text(data.dueDate, 40),
    items: items.map((item: any) => ({
      description: text(item?.description, 300),
      amount: Number.isFinite(Number(item?.amount)) ? Number(item.amount) : 0,
    })),
    totalAmount: Number.isFinite(Number(data.totalAmount)) ? Number(data.totalAmount) : 0,
    notes: text(data.notes, 2000) || undefined,
    tenantName: text(data.tenantName, 120),
    propertyName: text(data.propertyName, 120),
  };
}

/**
 * Confirms the caller has an active subscription, that every address is the one
 * on file for that invoice's tenant in the caller's own account, and that every
 * invoice is saved in that account. Without this, these actions could send email
 * from Mwine to any address. Returns the saved invoices, which are used instead
 * of the copies the browser sent, so the email always matches the record.
 */
async function authoriseRecipients(
  idToken: string,
  recipients: Recipient[]
): Promise<{ uid: string; invoices: SavedInvoice[] } | null> {
  const uid = await getSubscribedUid(idToken);
  if (!uid) return null;

  const ids = recipients.map((r) => ({ tenantId: r.invoice?.tenantId, invoiceId: r.invoice?.id }));
  if (ids.some(({ tenantId, invoiceId }) => !DOC_ID_PATTERN.test(String(tenantId)) || !DOC_ID_PATTERN.test(String(invoiceId)))) {
    return null;
  }

  try {
    const db = getAdminDb();
    const account = db.collection('users').doc(uid);
    const [tenantSnapshots, invoiceSnapshots] = await Promise.all([
      db.getAll(...ids.map(({ tenantId }) => account.collection('tenants').doc(tenantId))),
      db.getAll(...ids.map(({ invoiceId }) => account.collection('invoices').doc(invoiceId))),
    ]);

    const invoices: SavedInvoice[] = [];
    for (let index = 0; index < recipients.length; index++) {
      const onFile = normaliseEmail(tenantSnapshots[index].data()?.email);
      const saved = invoiceSnapshots[index].data();
      if (onFile === '' || onFile !== normaliseEmail(recipients[index].tenantEmail)) return null;
      if (!saved || saved.tenantId !== ids[index].tenantId) return null;
      invoices.push(toSavedInvoice(ids[index].invoiceId, saved));
    }
    return { uid, invoices };
  } catch (error) {
    console.error('[Invoice email] Recipient check failed:', error);
    return null;
  }
}

function subjectFor(invoice: SavedInvoice, customSubject?: string): string {
  const custom = typeof customSubject === 'string' ? customSubject.replace(/[\r\n]+/g, ' ').trim().slice(0, 150) : '';
  return custom || `Invoice ${invoiceNumber(invoice.id)} for ${invoice.propertyName}`;
}

/** Saves the PDF copies first, then builds each email with its download link. */
async function prepareEmails(
  uid: string,
  identity: LandlordIdentity,
  entries: { invoice: SavedInvoice; tenantEmail: string; customSubject?: string }[]
): Promise<EmailMessage[]> {
  const db = getAdminDb();
  const brandSnap = await db.collection('invoice_branding').doc(uid).get();
  const branding = brandSnap.exists ? activeInvoiceBranding(sanitizeInvoiceBranding(brandSnap.data())) : null;

  const createdAt = new Date().toISOString();
  const documents = entries.map((entry) => {
    const data: InvoiceDocument = {
      invoice: entry.invoice,
      tenantEmail: entry.tenantEmail.trim(),
      landlordName: identity.name,
      payment: identity.payment,
      contact: identity.contact,
      ...(branding ? { branding } : {}),
    };
    const record: StoredDocument = { uid, kind: 'invoice', createdAt, data };
    return { token: newDocumentToken(), record, data };
  });

  // Without the saved copy the link would not work, so the email goes without it.
  const saved = await saveDocuments(db, documents.map(({ token, record }) => ({ token, record })));

  return documents.map(({ token, data }, index) => ({
    to: [entries[index].tenantEmail.trim()],
    subject: subjectFor(data.invoice, entries[index].customSubject),
    html: invoiceEmailHtml({ ...data, pdfUrl: saved ? documentUrl(token) : undefined, canReply: Boolean(identity.replyTo) }),
    ...(identity.replyTo ? { replyTo: identity.replyTo } : {}),
  }));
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
  /** Ignored: the notes saved on the invoice are what get sent. */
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
  _customNotes?: string
): Promise<SendEmailResponse> {
  if (!tenantEmail || !tenantEmail.trim()) {
    return {
      success: false,
      message: 'Tenant email address is missing or invalid.',
      resendConfigured: isResendConfigured(),
    };
  }

  const authorised = await authoriseRecipients(idToken, [{ invoice, tenantEmail }]);
  if (!authorised) {
    return { success: false, message: NOT_AUTHORISED_MESSAGE, resendConfigured: isResendConfigured() };
  }
  const { uid, invoices } = authorised;

  const reservation = await reserveUsage(uid, 'email', 1);
  if (!reservation.allowed) {
    return { success: false, message: reservation.message, resendConfigured: isResendConfigured() };
  }

  let res: Awaited<ReturnType<typeof sendEmail>>;
  try {
    const identity = await getLandlordIdentity(getAdminDb(), uid);
    const [message] = await prepareEmails(uid, identity, [{ invoice: invoices[0], tenantEmail, customSubject }]);
    res = await sendEmail(message);
  } catch (error) {
    console.error('[Invoice email] Could not send invoice:', error);
    res = { success: false, message: 'The invoice could not be sent. Please try again.', resendConfigured: isResendConfigured() };
  }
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

  const authorised = items.length > MAX_BULK_EMAILS ? null : await authoriseRecipients(idToken, items);
  if (!authorised) {
    return {
      success: false,
      totalCount: items.length,
      successCount: 0,
      failCount: items.length,
      message: NOT_AUTHORISED_MESSAGE,
      resendConfigured: isResendConfigured(),
    };
  }
  const { uid, invoices } = authorised;

  if (!isResendConfigured()) {
    console.warn('[Invoice email] RESEND_API_KEY is missing for bulk email sending.');
    return {
      success: false,
      totalCount: items.length,
      successCount: 0,
      failCount: items.length,
      message: 'Email sending is not configured on the server yet.',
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
    const identity = await getLandlordIdentity(getAdminDb(), uid);
    const messages = await prepareEmails(
      uid,
      identity,
      items.map((item, index) => ({ invoice: invoices[index], tenantEmail: item.tenantEmail, customSubject: item.customSubject }))
    );
    const results = await sendEmailBatch(messages);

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
    console.error('[Invoice email] Unhandled exception in sendBulkInvoiceEmails:', error);
    await reservation.release();
    return {
      success: false,
      totalCount: items.length,
      successCount: 0,
      failCount: items.length,
      message: 'Bulk email failed. Please try again.',
      resendConfigured: isResendConfigured(),
    };
  }
}
