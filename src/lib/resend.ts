import { Resend } from 'resend';
import type { Invoice } from '@/lib/types';
import { format } from 'date-fns';
import { escapeHtml } from '@/lib/html';

/**
 * Every email the app sends goes through this file. To change provider, replace
 * the client and the bodies of sendEmail and sendEmailBatch. Callers never touch
 * the provider directly. Firebase Auth emails are separate: they follow the SMTP
 * settings in the Firebase console.
 */
let resendClient: Resend | null = null;

function getResendClient(): Resend {
  if (!resendClient) {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      throw new Error('RESEND_API_KEY environment variable is missing.');
    }
    resendClient = new Resend(apiKey);
  }
  return resendClient;
}

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim() !== '');
}

function getFromEmailAddress(): string {
  const envFrom = process.env.RESEND_FROM_EMAIL?.trim();
  return envFrom || 'Assetta <reminders@assetta.site>';
}

export interface EmailMessage {
  to: string[];
  subject: string;
  html: string;
  /** Where replies go, such as the landlord's own address. */
  replyTo?: string;
}

export interface EmailBatchResult {
  id?: string;
  error?: string;
}

const MISSING_KEY_MESSAGE = 'RESEND_API_KEY is missing in server environment variables.';

export async function sendEmail(
  message: EmailMessage & { customFrom?: string }
): Promise<{ success: boolean; message: string; data?: { id: string } | null; resendConfigured: boolean }> {
  if (!isResendConfigured()) {
    return { success: false, message: MISSING_KEY_MESSAGE, resendConfigured: false };
  }

  const { customFrom, ...content } = message;
  try {
    const response = await getResendClient().emails.send({
      from: customFrom || getFromEmailAddress(),
      ...content,
    });

    if (response.error) {
      console.error('[Email] Send failed:', response.error.message);
      return { success: false, message: `Email error: ${response.error.message}`, resendConfigured: true };
    }

    return {
      success: true,
      message: `Email successfully sent to ${content.to.join(', ')}`,
      data: response.data,
      resendConfigured: true,
    };
  } catch (err: any) {
    console.error('[Email] Unexpected exception during send:', err);
    return {
      success: false,
      message: `Email dispatch exception: ${err?.message || 'Unknown error'}`,
      resendConfigured: true,
    };
  }
}

/** Sends messages in provider-sized batches. Results line up with `messages`. */
export async function sendEmailBatch(messages: EmailMessage[]): Promise<EmailBatchResult[]> {
  const BATCH_SIZE = 100;
  const from = getFromEmailAddress();
  const results: EmailBatchResult[] = [];

  for (let i = 0; i < messages.length; i += BATCH_SIZE) {
    const slice = messages.slice(i, i + BATCH_SIZE);
    const { data, error } = await getResendClient().batch.send(slice.map((m) => ({ from, ...m })));

    if (error) {
      console.error('[Email] Batch send failed:', error.message);
    }
    slice.forEach((_, index) => {
      const id = data?.data?.[index]?.id;
      results.push(id ? { id } : { error: error?.message || 'Failed to obtain email dispatch ID' });
    });
  }

  return results;
}

export interface InvoiceEmailPayload {
  invoice: Invoice;
  tenantEmail: string;
  customNotes?: string;
  customSubject?: string;
}

export function generateInvoiceEmailHTML(invoice: Invoice, tenantEmail: string, customNotes?: string): string {
  const { issueDate, dueDate, items, totalAmount } = invoice;
  const tenantName = escapeHtml(invoice.tenantName);
  const propertyName = escapeHtml(invoice.propertyName);
  const displayNotes = escapeHtml(customNotes || invoice.notes);
  const formattedIssue = issueDate ? format(new Date(issueDate), 'PPP') : format(new Date(), 'PPP');
  const formattedDue = dueDate ? format(new Date(dueDate), 'PPP') : 'Upon receipt';

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Invoice from Assetta</title>
      <style>
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          background-color: #f8fafc;
          margin: 0;
          padding: 24px;
          color: #0f172a;
        }
        .wrapper {
          max-width: 600px;
          margin: 0 auto;
          background: #ffffff;
          border-radius: 12px;
          border: 1px solid #e2e8f0;
          overflow: hidden;
          box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);
        }
        .header {
          background-color: #0f172a;
          color: #ffffff;
          padding: 32px 28px;
          text-align: left;
        }
        .header h1 {
          margin: 0 0 6px 0;
          font-size: 24px;
          font-weight: 700;
          letter-spacing: -0.5px;
        }
        .header p {
          margin: 0;
          color: #94a3b8;
          font-size: 14px;
        }
        .body-content {
          padding: 28px;
        }
        .meta-grid {
          display: table;
          width: 100%;
          margin-bottom: 24px;
          border-bottom: 1px solid #f1f5f9;
          padding-bottom: 20px;
        }
        .meta-col {
          display: table-cell;
          width: 50%;
          vertical-align: top;
        }
        .meta-label {
          font-size: 12px;
          text-transform: uppercase;
          color: #64748b;
          font-weight: 600;
          margin-bottom: 4px;
          letter-spacing: 0.5px;
        }
        .meta-value {
          font-size: 15px;
          color: #0f172a;
          font-weight: 500;
        }
        .items-table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 16px;
          margin-bottom: 24px;
        }
        .items-table th {
          background-color: #f8fafc;
          color: #475569;
          font-size: 12px;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          text-align: left;
          padding: 12px 14px;
          border-bottom: 1px solid #e2e8f0;
        }
        .items-table td {
          padding: 14px;
          border-bottom: 1px solid #f1f5f9;
          font-size: 14px;
          color: #334155;
        }
        .amount-col {
          text-align: right !important;
        }
        .total-box {
          background-color: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 16px 20px;
          text-align: right;
          margin-bottom: 24px;
        }
        .total-label {
          font-size: 13px;
          color: #64748b;
          margin-bottom: 2px;
        }
        .total-amount {
          font-size: 22px;
          font-weight: 700;
          color: #0f172a;
        }
        .notes-box {
          background-color: #fffbeb;
          border: 1px solid #fef3c7;
          border-radius: 8px;
          padding: 16px;
          font-size: 13px;
          color: #92400e;
          margin-bottom: 24px;
        }
        .footer {
          background-color: #f8fafc;
          border-top: 1px solid #e2e8f0;
          padding: 20px;
          text-align: center;
          font-size: 12px;
          color: #64748b;
        }
      </style>
    </head>
    <body>
      <div class="wrapper">
        <div class="header">
          <h1>INVOICE</h1>
          <p>Assetta Property Management Platform</p>
        </div>
        
        <div class="body-content">
          <div class="meta-grid">
            <div class="meta-col">
              <div class="meta-label">Billed To</div>
              <div class="meta-value">${tenantName}</div>
              <div style="font-size:13px; color:#64748b; margin-top:2px;">${escapeHtml(tenantEmail)}</div>
              <div style="font-size:13px; color:#64748b;">${propertyName}</div>
            </div>
            <div class="meta-col" style="text-align: right;">
              <div class="meta-label">Invoice Details</div>
              <div class="meta-value">Issued: ${formattedIssue}</div>
              <div style="font-size:13px; color:#ef4444; font-weight:600; margin-top:4px;">Due Date: ${formattedDue}</div>
            </div>
          </div>

          <table class="items-table">
            <thead>
              <tr>
                <th>Item Description</th>
                <th class="amount-col">Amount (ZMW)</th>
              </tr>
            </thead>
            <tbody>
              ${items.map(item => `
                <tr>
                  <td>${escapeHtml(item.description)}</td>
                  <td class="amount-col">ZMW ${Number(item.amount || 0).toLocaleString()}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div class="total-box">
            <div class="total-label">Total Amount Due</div>
            <div class="total-amount">ZMW ${Number(totalAmount || 0).toLocaleString()}</div>
          </div>

          ${displayNotes ? `
            <div class="notes-box">
              <strong>Payment Instructions & Notes:</strong><br/>
              ${displayNotes}
            </div>
          ` : ''}
        </div>

        <div class="footer">
          <p>This automated invoice was issued by Assetta Property Management System.</p>
          <p>If you have any questions, please contact your property manager.</p>
        </div>
      </div>
    </body>
    </html>
  `;
}
