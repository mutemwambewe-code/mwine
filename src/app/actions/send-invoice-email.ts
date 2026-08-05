'use server';

import type { Invoice } from '@/lib/types';
import { getResendClient, getFromEmailAddress, generateInvoiceEmailHTML, isResendConfigured } from '@/lib/resend';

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
  invoice: Invoice,
  tenantEmail: string,
  customSubject?: string,
  customNotes?: string
): Promise<SendEmailResponse> {
  console.log('[Resend Action] Preparing to send invoice email to:', tenantEmail);

  if (!tenantEmail || !tenantEmail.trim()) {
    return {
      success: false,
      message: 'Tenant email address is missing or invalid.',
      resendConfigured: isResendConfigured(),
    };
  }

  if (!isResendConfigured()) {
    console.warn('[Resend Action] RESEND_API_KEY environment variable is not configured.');
    return {
      success: false,
      message: 'RESEND_API_KEY is not configured in environment variables. Please add RESEND_API_KEY to send live emails via Resend.',
      resendConfigured: false,
    };
  }

  try {
    const resend = getResendClient();
    const from = getFromEmailAddress();
    const subject = customSubject || `Invoice #${invoice.id.slice(0, 8)} from Assetta for ${invoice.propertyName}`;
    const html = generateInvoiceEmailHTML(invoice, tenantEmail, customNotes);

    const { data, error } = await resend.emails.send({
      from,
      to: [tenantEmail.trim()],
      subject,
      html,
    });

    if (error) {
      console.error('[Resend Action] Resend API Error:', error);
      return {
        success: false,
        message: `Resend error: ${error.message}`,
        resendConfigured: true,
      };
    }

    console.log('[Resend Action] Invoice email sent successfully, ID:', data?.id);
    return {
      success: true,
      message: `Invoice email successfully sent to ${tenantEmail}`,
      emailId: data?.id,
      resendConfigured: true,
    };
  } catch (error: any) {
    console.error('[Resend Action] Error sending invoice email via Resend:', error);
    return {
      success: false,
      message: `Failed to send email: ${error?.message || 'Unknown error'}`,
      resendConfigured: isResendConfigured(),
    };
  }
}

/**
 * Sends a batch/bulk set of invoice emails via Resend Batch API (resend.batch.send)
 */
export async function sendBulkInvoiceEmails(
  items: BulkSendEmailItem[]
): Promise<BulkSendEmailResponse> {
  console.log(`[Resend Action] Starting bulk send for ${items.length} invoices via Resend Batch API.`);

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

  try {
    const resend = getResendClient();
    const from = getFromEmailAddress();
    
    // Prepare all email payloads for Resend batch API
    const preparedItems = items.map((item) => {
      const subject = item.customSubject || `Invoice from Assetta for ${item.invoice.propertyName}`;
      const html = generateInvoiceEmailHTML(item.invoice, item.tenantEmail, item.customNotes);
      return {
        item,
        payload: {
          from,
          to: [item.tenantEmail.trim()],
          subject,
          html,
        },
      };
    });

    // Chunk requests into batches of max 100 items as required by Resend Batch API
    const BATCH_SIZE = 100;
    const details: { tenantEmail: string; status: 'sent' | 'failed'; error?: string; id?: string }[] = [];
    let overallSuccessCount = 0;
    let overallFailCount = 0;

    for (let i = 0; i < preparedItems.length; i += BATCH_SIZE) {
      const batchSlice = preparedItems.slice(i, i + BATCH_SIZE);
      const batchPayloads = batchSlice.map((b) => b.payload);

      console.log(`[Resend Action] Executing resend.batch.send for items ${i + 1} to ${i + batchSlice.length}`);
      
      const { data, error } = await resend.batch.send(batchPayloads);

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
        // Resend batch returns an array of responses for each email in order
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
