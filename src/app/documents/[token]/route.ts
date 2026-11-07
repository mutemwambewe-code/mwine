import { getAdminDb } from '@/lib/firebase-admin';
import { isDocumentToken, loadDocument } from '@/lib/documents/store';
import {
  buildInvoicePdf,
  buildMessagePdf,
  invoicePdfFileName,
  messagePdfFileName,
  pdfBytes,
} from '@/lib/pdf/documents';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PRIVATE_HEADERS = {
  'Cache-Control': 'private, no-store, max-age=0',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

function notFound() {
  return new Response('This document link is not valid.', {
    status: 404,
    headers: { ...PRIVATE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

/**
 * The PDF copy of an invoice or message that Assetta emailed to a tenant. The
 * random token in the link is the only key, the same way the email itself is
 * the tenant's copy. Every failure looks the same, so links cannot be probed.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isDocumentToken(token)) return notFound();

  try {
    const record = await loadDocument(getAdminDb(), token);
    if (!record) return notFound();

    const pdf =
      record.kind === 'invoice'
        ? { bytes: pdfBytes(buildInvoicePdf(record.data)), name: invoicePdfFileName(record.data.invoice.id) }
        : { bytes: pdfBytes(buildMessagePdf(record.data)), name: messagePdfFileName(record.data.sentAt) };

    return new Response(Buffer.from(pdf.bytes), {
      headers: {
        ...PRIVATE_HEADERS,
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${pdf.name}"`,
      },
    });
  } catch (error) {
    console.error('[Documents] Could not build PDF:', error);
    return notFound();
  }
}
