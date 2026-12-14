import { jsPDF } from 'jspdf';
import { WORDMARK_PNG_BASE64, WORDMARK_SIZE } from '@/lib/brand/wordmark-png';
import { formatDocDate, formatMoney } from '@/lib/documents/format';
import { landlordContactLines, type LandlordContact } from '@/lib/landlord-contact';
import { activeInvoiceBranding, type InvoiceBranding } from '@/lib/invoice-branding';
import {
  hasRentPaymentDetails,
  invoiceNumber,
  rentPaymentBlocks,
  type RentPaymentDetails,
} from '@/lib/rent-payment-details';

/**
 * Branded PDF copies of what Mwine sends: invoices and tenant messages. Runs in
 * the browser (the landlord's own download) and on the server (the link in each
 * email). Only text and Mwine's own logo are drawn, never user-supplied files
 * or paths, which keeps clear of the jsPDF file-loading issues.
 */

export type InvoiceDocument = {
  invoice: {
    id: string;
    issueDate: string;
    dueDate: string;
    items: { description: string; amount: number }[];
    totalAmount: number;
    notes?: string;
    tenantName: string;
    propertyName: string;
  };
  tenantEmail?: string;
  landlordName: string;
  payment: RentPaymentDetails;
  /** How to reach the landlord. Missing on documents saved before contacts existed. */
  contact?: LandlordContact;
  /** Optional custom branding set by the account owner. */
  branding?: InvoiceBranding | null;
};

export type MessageDocument = {
  title: string;
  body: string;
  recipientName: string;
  property?: string;
  senderName: string;
  sentAt: string;
  /** How to reach the sender. Missing on documents saved before contacts existed. */
  contact?: LandlordContact;
};

const NAVY = '#00144A';
const ORANGE = '#F97420';
const INK = '#0F172A';
const BODY = '#334155';
const MUTED = '#64748B';
const LINE = '#E2E8F0';
const PANEL = '#F8FAFC';

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 18;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM = PAGE_H - 22;

/** The built-in PDF fonts cover Latin-1 only: map common symbols, replace the rest. */
export function pdfText(value: unknown): string {
  return String(value ?? '')
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/…/g, '...')
    .replace(/[   ]/g, ' ')
    .replace(/[^\n -~¡-ÿ]/g, '?');
}

class Writer {
  doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  y = MARGIN;

  ensure(height: number) {
    if (this.y + height > BOTTOM) {
      this.doc.addPage();
      this.y = MARGIN + 4;
    }
  }

  font(size: number, style: 'normal' | 'bold' = 'normal', color = BODY) {
    this.doc.setFont('helvetica', style);
    this.doc.setFontSize(size);
    this.doc.setTextColor(color);
  }

  /** Writes wrapped text and moves down. Returns the lines written. */
  paragraph(text: string, size = 10, color = BODY, style: 'normal' | 'bold' = 'normal', width = CONTENT_W, x = MARGIN) {
    this.font(size, style, color);
    const lineHeight = size * 0.45;
    const lines = this.doc.splitTextToSize(pdfText(text), width) as string[];
    for (const line of lines) {
      this.ensure(lineHeight);
      this.doc.text(line, x, this.y);
      this.y += lineHeight;
    }
    return lines;
  }

  header(
    eyebrow: string,
    title: string,
    rightLines: string[],
    options?: { logoDataUrl?: string; logoPosition?: 'left' | 'right'; accentColor?: string }
  ) {
    const accent = options?.accentColor || NAVY;
    const barColor = options?.accentColor || ORANGE;
    const pos = options?.logoPosition ?? 'left';
    const logoW = 42;
    const logoH = (logoW * WORDMARK_SIZE.height) / WORDMARK_SIZE.width;
    const logoSrc = options?.logoDataUrl || `data:image/png;base64,${WORDMARK_PNG_BASE64}`;
    const imgFormat = logoSrc.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';

    const logoX = pos === 'right' ? PAGE_W - MARGIN - logoW : MARGIN;
    const textX = pos === 'right' ? MARGIN : PAGE_W - MARGIN;
    const textAlign = pos === 'right' ? ('left' as const) : ('right' as const);

    try {
      this.doc.addImage(logoSrc, imgFormat, logoX, MARGIN, logoW, logoH);
    } catch {
      this.doc.addImage(`data:image/png;base64,${WORDMARK_PNG_BASE64}`, 'PNG', logoX, MARGIN, logoW, logoH);
    }

    this.font(8, 'bold', MUTED);
    this.doc.text(pdfText(eyebrow.toUpperCase()), textX, MARGIN + 3, { align: textAlign });
    this.font(18, 'bold', accent);
    this.doc.text(pdfText(title), textX, MARGIN + 11, { align: textAlign });
    this.font(9, 'normal', MUTED);
    rightLines.forEach((line, index) =>
      this.doc.text(pdfText(line), textX, MARGIN + 17 + index * 4.6, { align: textAlign })
    );

    this.y = Math.max(MARGIN + logoH, MARGIN + 17 + rightLines.length * 4.6) + 6;
    this.doc.setFillColor(barColor);
    this.doc.rect(MARGIN, this.y, 14, 1, 'F');
    this.y += 9;
  }

  sectionTitle(text: string) {
    this.ensure(12);
    this.font(8, 'bold', MUTED);
    this.doc.text(pdfText(text.toUpperCase()), MARGIN, this.y);
    this.y += 5.5;
  }

  footer(note: string) {
    const pages = this.doc.getNumberOfPages();
    for (let page = 1; page <= pages; page++) {
      this.doc.setPage(page);
      this.doc.setDrawColor(LINE);
      this.doc.setLineWidth(0.2);
      this.doc.line(MARGIN, PAGE_H - 15, PAGE_W - MARGIN, PAGE_H - 15);
      this.font(7.5, 'normal', MUTED);
      this.doc.text(pdfText(note), MARGIN, PAGE_H - 10);
      this.doc.text(`Page ${page} of ${pages}`, PAGE_W - MARGIN, PAGE_H - 10, { align: 'right' });
    }
  }
}

export function buildInvoicePdf(input: InvoiceDocument): jsPDF {
  const { invoice, tenantEmail, landlordName, payment } = input;
  const brand = activeInvoiceBranding(input.branding);
  const accent = brand?.accentColor || NAVY;
  const senderDisplay = brand?.businessName || landlordName;
  const number = invoiceNumber(invoice.id);
  const w = new Writer();

  w.header(
    'Invoice',
    number,
    [
      `Issued ${formatDocDate(invoice.issueDate)}`,
      invoice.dueDate ? `Due ${formatDocDate(invoice.dueDate)}` : 'Due on receipt',
    ],
    brand
      ? {
          logoDataUrl: brand.logoDataUrl || undefined,
          logoPosition: brand.logoPosition,
          accentColor: brand.accentColor,
        }
      : undefined
  );

  // Parties
  const colW = CONTENT_W / 2 - 4;
  const top = w.y;
  w.sectionTitle('Billed to');
  w.paragraph(invoice.tenantName, 11, INK, 'bold', colW);
  w.paragraph(invoice.propertyName, 9.5, BODY, 'normal', colW);
  if (tenantEmail) w.paragraph(tenantEmail, 9.5, MUTED, 'normal', colW);
  const leftBottom = w.y;

  w.y = top;
  w.font(8, 'bold', MUTED);
  w.doc.text('FROM', MARGIN + colW + 8, w.y);
  w.y += 5.5;
  w.paragraph(senderDisplay, 11, INK, 'bold', colW, MARGIN + colW + 8);
  const brandedLines = brand
    ? [brand.businessAddress, brand.businessPhone, brand.businessEmail].filter(Boolean)
    : [];
  const contactLines = brandedLines.length > 0 ? brandedLines : landlordContactLines(input.contact);
  if (contactLines.length === 0) w.paragraph('Landlord or property manager', 9.5, MUTED, 'normal', colW, MARGIN + colW + 8);
  for (const line of contactLines) w.paragraph(line, 9.5, BODY, 'normal', colW, MARGIN + colW + 8);
  w.y = Math.max(leftBottom, w.y) + 8;

  // Items
  const amountX = PAGE_W - MARGIN - 4;
  const drawTableHead = () => {
    w.doc.setFillColor(PANEL);
    w.doc.rect(MARGIN, w.y - 5, CONTENT_W, 8, 'F');
    w.font(8, 'bold', MUTED);
    w.doc.text('DESCRIPTION', MARGIN + 4, w.y);
    w.doc.text('AMOUNT', amountX, w.y, { align: 'right' });
    w.y += 8;
  };
  w.ensure(20);
  drawTableHead();
  for (const item of invoice.items) {
    w.font(10, 'normal', BODY);
    const lines = w.doc.splitTextToSize(pdfText(item.description), CONTENT_W - 50) as string[];
    const rowHeight = lines.length * 4.5 + 4;
    if (w.y + rowHeight > BOTTOM) {
      w.doc.addPage();
      w.y = MARGIN + 6;
      drawTableHead();
    }
    w.font(10, 'normal', BODY);
    lines.forEach((line, index) => w.doc.text(line, MARGIN + 4, w.y + index * 4.5));
    w.doc.text(formatMoney(item.amount), amountX, w.y, { align: 'right' });
    w.y += rowHeight - 1;
    w.doc.setDrawColor(LINE);
    w.doc.setLineWidth(0.2);
    w.doc.line(MARGIN, w.y - 2.5, PAGE_W - MARGIN, w.y - 2.5);
    w.y += 2;
  }

  // Total
  w.ensure(18);
  w.doc.setFillColor(accent);
  w.doc.roundedRect(PAGE_W - MARGIN - 78, w.y, 78, 15, 2, 2, 'F');
  w.font(8, 'bold', '#E2E8F0');
  w.doc.text('TOTAL DUE', PAGE_W - MARGIN - 74, w.y + 6);
  w.font(13, 'bold', '#FFFFFF');
  w.doc.text(formatMoney(invoice.totalAmount), PAGE_W - MARGIN - 4, w.y + 10.5, { align: 'right' });
  w.y += 25;

  // How to pay
  w.sectionTitle('How to pay');
  if (hasRentPaymentDetails(payment)) {
    w.paragraph(`Use ${number} as your payment reference.`, 10, INK, 'bold');
    w.y += 2;
    for (const block of rentPaymentBlocks(payment)) {
      w.ensure(8 + block.rows.length * 5);
      w.paragraph(block.title, 10, accent, 'bold');
      for (const row of block.rows) {
        w.ensure(5);
        w.font(9.5, 'normal', MUTED);
        w.doc.text(pdfText(row.label), MARGIN, w.y);
        w.font(9.5, 'bold', INK);
        w.doc.text(pdfText(row.value), MARGIN + 34, w.y);
        w.y += 5;
      }
      w.y += 2;
    }
    if (payment.instructions) {
      w.paragraph(payment.instructions, 9.5, BODY);
      w.y += 2;
    }
    w.paragraph(
      `These payment details were provided by ${landlordName}. Pay only into accounts you recognise, and check with them directly if anything looks different. Mwine does not collect or hold rent.`,
      8,
      MUTED
    );
  } else {
    w.paragraph(`Contact ${landlordName} for payment details. Quote ${number} as your reference.`, 10, BODY);
  }

  if (invoice.notes) {
    w.y += 6;
    w.sectionTitle('Notes');
    w.paragraph(invoice.notes, 9.5, BODY);
  }

  if (brand?.footerText) {
    w.y += 6;
    w.paragraph(brand.footerText, 8.5, MUTED);
  }

  w.footer(`Invoice ${number} issued through Mwine (assetta.site) on behalf of ${senderDisplay}.`);
  return w.doc;
}

export function buildMessagePdf(input: MessageDocument): jsPDF {
  const w = new Writer();
  w.header('Message', input.title, [formatDocDate(input.sentAt)]);

  const rows: [string, string][] = [
    ['To', input.recipientName],
    ...(input.property ? ([['Property', input.property]] as [string, string][]) : []),
    ['From', input.senderName],
    ...landlordContactLines(input.contact).map((line): [string, string] => ['', line]),
    ['Sent', formatDocDate(input.sentAt)],
  ];
  for (const [label, value] of rows) {
    w.font(9.5, 'normal', MUTED);
    w.doc.text(label, MARGIN, w.y);
    w.font(9.5, 'bold', INK);
    w.doc.text(pdfText(value), MARGIN + 24, w.y);
    w.y += 5.5;
  }
  w.y += 4;
  w.doc.setDrawColor(LINE);
  w.doc.setLineWidth(0.2);
  w.doc.line(MARGIN, w.y, PAGE_W - MARGIN, w.y);
  w.y += 9;

  for (const paragraph of input.body.split(/\n+/).filter((p) => p.trim() !== '')) {
    w.paragraph(paragraph, 10.5, BODY);
    w.y += 3;
  }

  w.footer(`Sent by ${input.senderName} through Mwine (assetta.site). Kept as a record of this message.`);
  return w.doc;
}

export function pdfBytes(doc: jsPDF): Uint8Array {
  return new Uint8Array(doc.output('arraybuffer'));
}

export function invoicePdfFileName(invoiceId: string): string {
  return `Mwine-${invoiceNumber(invoiceId)}.pdf`;
}

export function messagePdfFileName(sentAt: string): string {
  const day = new Date(sentAt);
  const stamp = Number.isNaN(day.getTime()) ? 'message' : day.toISOString().slice(0, 10);
  return `Mwine-message-${stamp}.pdf`;
}
