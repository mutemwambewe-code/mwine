import { escapeHtml } from '@/lib/html';
import { EMAIL_COLORS, emailParagraphs, renderEmail } from '@/lib/email/layout';
import { formatDocDate, formatMoney } from '@/lib/documents/format';
import { tenantRightsFooterHtml } from '@/lib/legal/notices';
import type { InvoiceDocument } from '@/lib/pdf/documents';
import { activeInvoiceBranding } from '@/lib/invoice-branding';
import { landlordContactHtml } from '@/lib/landlord-contact';
import { hasRentPaymentDetails, invoiceNumber, rentPaymentBlocks } from '@/lib/rent-payment-details';

const c = EMAIL_COLORS;

function paymentSection(input: InvoiceDocument, number: string): string {
  const { payment, landlordName } = input;
  const name = escapeHtml(landlordName);

  if (!hasRentPaymentDetails(payment)) {
    return `<p style="margin:0;">Contact ${name} for payment details, and quote <strong>${escapeHtml(number)}</strong> as your reference.</p>`;
  }

  const blocks = rentPaymentBlocks(payment)
    .map(
      (block) => `<tr><td style="padding:12px 0 4px 0;font-size:14px;font-weight:700;color:${c.navy};">${escapeHtml(block.title)}</td></tr>
${block.rows
  .map(
    (row) => `<tr><td style="padding:2px 0;font-size:14px;color:${c.body};">
  <span style="display:inline-block;min-width:130px;color:${c.muted};">${escapeHtml(row.label)}</span><strong style="color:${c.ink};">${escapeHtml(row.value)}</strong>
</td></tr>`
  )
  .join('')}`
    )
    .join('');

  return `<p style="margin:0 0 4px 0;">Use <strong style="color:${c.ink};">${escapeHtml(number)}</strong> as your payment reference.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${blocks}</table>
${payment.instructions ? `<div style="margin-top:12px;">${emailParagraphs(payment.instructions)}</div>` : ''}
<p style="margin:12px 0 0 0;font-size:12px;line-height:1.5;color:${c.muted};">These payment details come from ${name}. Pay only into accounts you recognise, and check with them directly if anything looks different. Mwine does not collect or hold rent.</p>`;
}

/** The invoice email a landlord sends a tenant. Every value is escaped here. */
export function invoiceEmailHtml(input: InvoiceDocument & { pdfUrl?: string; canReply: boolean }): string {
  const { invoice, landlordName, pdfUrl, canReply } = input;
  const brand = activeInvoiceBranding(input.branding);
  const accent = brand?.accentColor || c.navy;
  const senderDisplay = brand?.businessName || landlordName;
  const number = invoiceNumber(invoice.id);
  const due = invoice.dueDate ? formatDocDate(invoice.dueDate) : 'on receipt';

  const items = invoice.items
    .map(
      (item) => `<tr>
  <td style="padding:12px 0;border-bottom:1px solid ${c.line};font-size:14px;color:${c.body};">${escapeHtml(item.description)}</td>
  <td align="right" style="padding:12px 0;border-bottom:1px solid ${c.line};font-size:14px;color:${c.ink};white-space:nowrap;">${escapeHtml(formatMoney(item.amount))}</td>
</tr>`
    )
    .join('');

  const panel = (label: string, value: string) =>
    `<td style="padding:0 16px 0 0;vertical-align:top;">
  <div style="font-size:11px;font-weight:600;letter-spacing:0.8px;text-transform:uppercase;color:${c.muted};">${escapeHtml(label)}</div>
  <div style="font-size:15px;font-weight:600;color:${c.ink};margin-top:2px;">${escapeHtml(value)}</div>
</td>`;

  const body = `<p style="margin:0 0 14px 0;">Hello ${escapeHtml(invoice.tenantName)},</p>
<p style="margin:0 0 22px 0;">${escapeHtml(senderDisplay)} has sent you an invoice for ${escapeHtml(invoice.propertyName)}.</p>

<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${c.panel};border:1px solid ${c.line};border-radius:12px;">
  <tr><td style="padding:20px;">
    <div style="font-size:11px;font-weight:600;letter-spacing:0.8px;text-transform:uppercase;color:${c.muted};">Amount due</div>
    <div style="font-size:28px;font-weight:700;color:${escapeHtml(accent)};margin:2px 0 14px 0;letter-spacing:-0.4px;">${escapeHtml(formatMoney(invoice.totalAmount))}</div>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
      ${panel('Due', due)}${panel('Invoice', number)}${panel('Issued', formatDocDate(invoice.issueDate))}
    </tr></table>
  </td></tr>
</table>

<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:22px 0 4px 0;">
  <tr>
    <td style="padding:0 0 8px 0;border-bottom:1px solid ${c.line};font-size:11px;font-weight:600;letter-spacing:0.8px;text-transform:uppercase;color:${c.muted};">Description</td>
    <td align="right" style="padding:0 0 8px 0;border-bottom:1px solid ${c.line};font-size:11px;font-weight:600;letter-spacing:0.8px;text-transform:uppercase;color:${c.muted};">Amount</td>
  </tr>
  ${items}
  <tr>
    <td style="padding:14px 0 0 0;font-size:14px;font-weight:700;color:${c.ink};">Total due</td>
    <td align="right" style="padding:14px 0 0 0;font-size:16px;font-weight:700;color:${escapeHtml(accent)};white-space:nowrap;">${escapeHtml(formatMoney(invoice.totalAmount))}</td>
  </tr>
</table>

<h2 style="margin:30px 0 8px 0;font-size:16px;color:${escapeHtml(accent)};">How to pay</h2>
${paymentSection(input, number)}

${invoice.notes ? `<h2 style="margin:26px 0 8px 0;font-size:16px;color:${escapeHtml(accent)};">Notes</h2>${emailParagraphs(invoice.notes)}` : ''}
${brand?.footerText ? `<p style="margin:18px 0 0 0;font-size:13px;color:${c.muted};">${escapeHtml(brand.footerText)}</p>` : ''}
${landlordContactHtml(input.contact)}
${pdfUrl ? `<p style="margin:26px 0 6px 0;">Keep a copy of this invoice for your records:</p>` : ''}`;

  return renderEmail({
    preheader: `${formatMoney(invoice.totalAmount)} due ${due} for ${invoice.propertyName}.`,
    eyebrow: `Invoice ${number}`,
    heading: `Your invoice from ${senderDisplay}`,
    subheading: invoice.propertyName,
    bodyHtml: body,
    action: pdfUrl ? { label: 'Download PDF copy', href: pdfUrl } : undefined,
    footerHtml: `${
      canReply
        ? `Questions about this invoice? Reply to this email to reach ${escapeHtml(senderDisplay)}.`
        : `Questions about this invoice? Contact ${escapeHtml(senderDisplay)} directly.`
    }<br><br>${tenantRightsFooterHtml(senderDisplay)}`,
  });
}
