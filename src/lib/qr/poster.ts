/**
 * The print-ready A4 poster for a property's QR code. Runs in the browser when
 * a manager downloads it (jsPDF is loaded only then).
 *
 * The code is drawn as vector rectangles, so it stays sharp at any print size,
 * black on white with the full quiet zone and nothing in the middle. The two
 * posters differ in colour, title and wording, so they are not mixed up on a
 * notice board.
 */
import { jsPDF } from 'jspdf';
import { WORDMARK_PNG_BASE64, WORDMARK_SIZE } from '@/lib/brand/wordmark-png';
import { pdfText } from '@/lib/pdf/documents';
import { QR_TYPE_COPY } from '@/lib/qr/shared';
import { typedUrl, urlHost } from '@/lib/qr/links';
import { darkRuns, qrMatrix } from '@/lib/qr/render';
import type { QrCodeType } from '@/lib/types';

export type QrPosterInput = {
  type: QrCodeType;
  /** The full link in the code, such as https://assetta.site/q/{token}. */
  url: string;
  propertyName: string;
  propertyLocation?: string;
};

const NAVY = '#00144A';
const ORANGE = '#F97420';
const INK = '#0F172A';
const BODY = '#334155';
const MUTED = '#64748B';
const LINE = '#E2E8F0';

const PAGE_W = 210;
const MARGIN = 18;
const CONTENT_W = PAGE_W - MARGIN * 2;
const CENTRE = PAGE_W / 2;

/** Printed width of the code, quiet zone included. Well above the 30 mm minimum. */
export const POSTER_QR_MM = 100;

const THEMES: Record<
  QrCodeType,
  { band: string; eyebrowColor: string; titleColor: string; subColor: string; eyebrow: string; sub: string; panel: string }
> = {
  apply: {
    band: NAVY,
    eyebrowColor: ORANGE,
    titleColor: '#FFFFFF',
    subColor: '#CBD5E1',
    eyebrow: 'LOOKING FOR A PLACE TO RENT?',
    sub: 'Apply for a home here from your phone.',
    panel: '#F1F5F9',
  },
  report: {
    band: ORANGE,
    eyebrowColor: NAVY,
    titleColor: NAVY,
    subColor: NAVY,
    eyebrow: 'FOR RESIDENTS',
    sub: 'Repairs and complaints go straight to your property manager.',
    panel: '#FFF4EC',
  },
};

const NOTICES: Record<QrCodeType, { title: string; body: string }> = {
  apply: {
    title: 'No payment through this form',
    body: 'Applying is free and is not an offer of a tenancy. The property manager will contact you about next steps.',
  },
  report: {
    title: 'In an emergency',
    body: 'For fire, a gas leak, flooding or danger to anyone, contact the emergency services and your property manager directly. This form is not watched around the clock.',
  },
};

function setFont(doc: jsPDF, size: number, style: 'normal' | 'bold', color: string, family = 'helvetica') {
  doc.setFont(family, style);
  doc.setFontSize(size);
  doc.setTextColor(color);
}

/** The largest size (down to the last one given) at which the text fits in `maxLines` lines. */
function fitLines(doc: jsPDF, text: string, sizes: number[], width: number, maxLines: number): { size: number; lines: string[] } {
  for (const size of sizes) {
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(text, width) as string[];
    if (lines.length <= maxLines) return { size, lines };
  }
  const size = sizes[sizes.length - 1];
  doc.setFontSize(size);
  const lines = (doc.splitTextToSize(text, width) as string[]).slice(0, maxLines);
  lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\s*\S{0,3}$/, '')}...`;
  return { size, lines };
}

function drawCode(doc: jsPDF, url: string, x: number, y: number, width: number) {
  const matrix = qrMatrix(url);
  const cell = width / matrix.size;
  // A hair of overlap stops PDF viewers showing seams between rows.
  const bleed = 0.02;
  doc.setFillColor('#FFFFFF');
  doc.rect(x, y, width, width, 'F');
  doc.setFillColor('#000000');
  for (const run of darkRuns(matrix)) {
    doc.rect(x + run.x * cell, y + run.y * cell, run.length * cell + bleed, cell + bleed, 'F');
  }
}

export function buildQrPosterPdf(input: QrPosterInput): jsPDF {
  const { type, url } = input;
  const theme = THEMES[type];
  const propertyName = pdfText(input.propertyName.trim() || 'This property');
  const location = pdfText((input.propertyLocation ?? '').trim());
  const host = urlHost(url);

  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: `${QR_TYPE_COPY[type].posterTitle} - ${propertyName}`, creator: 'Assetta' });

  // Coloured band with the action.
  doc.setFillColor(theme.band);
  doc.rect(0, 0, PAGE_W, 70, 'F');
  setFont(doc, 10, 'bold', theme.eyebrowColor);
  doc.text(theme.eyebrow, CENTRE, 24, { align: 'center' });
  setFont(doc, 34, 'bold', theme.titleColor);
  const title = fitLines(doc, QR_TYPE_COPY[type].posterTitle, [34, 30, 26], CONTENT_W, 1);
  doc.text(title.lines[0], CENTRE, 42, { align: 'center' });
  setFont(doc, 12, 'normal', theme.subColor);
  doc.text(theme.sub, CENTRE, 56, { align: 'center' });

  // The property, so people know they are at the right place.
  setFont(doc, 24, 'bold', NAVY);
  const name = fitLines(doc, propertyName, [24, 20, 17], CONTENT_W, 2);
  doc.setFontSize(name.size);
  const nameLineH = name.size * 0.42;
  let y = 87;
  for (const line of name.lines) {
    doc.text(line, CENTRE, y, { align: 'center' });
    y += nameLineH;
  }
  if (location) {
    setFont(doc, 11, 'normal', MUTED);
    const [locationLine] = fitLines(doc, location, [11], CONTENT_W, 1).lines;
    doc.text(locationLine, CENTRE, y + 0.5, { align: 'center' });
  }

  // The code itself.
  const codeY = 108;
  const codeX = CENTRE - POSTER_QR_MM / 2;
  doc.setDrawColor(LINE);
  doc.setLineWidth(0.3);
  doc.roundedRect(codeX - 3, codeY - 3, POSTER_QR_MM + 6, POSTER_QR_MM + 6, 3, 3, 'S');
  drawCode(doc, url, codeX, codeY, POSTER_QR_MM);

  // How to use it, and a typed fallback.
  y = codeY + POSTER_QR_MM + 12;
  setFont(doc, 12, 'bold', INK);
  doc.text('Open your phone camera and point it at the code.', CENTRE, y, { align: 'center' });
  y += 8;
  setFont(doc, 9, 'normal', MUTED);
  doc.text('Cannot scan? Type this address into your browser:', CENTRE, y, { align: 'center' });
  y += 6.5;
  setFont(doc, 13, 'bold', INK, 'courier');
  doc.text(typedUrl(url), CENTRE, y, { align: 'center' });
  y += 8;

  setFont(doc, 9.5, 'normal', BODY);
  const check = doc.splitTextToSize(
    `Before you enter any details, check the page shows ${host} and ${propertyName}.`,
    CONTENT_W - 10
  ) as string[];
  for (const line of check.slice(0, 2)) {
    doc.text(line, CENTRE, y, { align: 'center' });
    y += 4.4;
  }

  // The notice for this kind of code.
  const notice = NOTICES[type];
  setFont(doc, 9, 'normal', BODY);
  const noticeLines = doc.splitTextToSize(notice.body, CONTENT_W - 12) as string[];
  const panelTop = Math.max(y + 3, 254);
  const panelH = 10 + noticeLines.length * 4.2;
  doc.setFillColor(theme.panel);
  doc.roundedRect(MARGIN, panelTop, CONTENT_W, panelH, 2.5, 2.5, 'F');
  setFont(doc, 9.5, 'bold', type === 'report' ? '#9A3412' : NAVY);
  doc.text(notice.title, MARGIN + 6, panelTop + 6.5);
  setFont(doc, 9, 'normal', BODY);
  noticeLines.forEach((line, index) => doc.text(line, MARGIN + 6, panelTop + 11.5 + index * 4.2));

  // Footer: who runs the page.
  const logoW = 24;
  const logoH = (logoW * WORDMARK_SIZE.height) / WORDMARK_SIZE.width;
  doc.addImage(`data:image/png;base64,${WORDMARK_PNG_BASE64}`, 'PNG', MARGIN, 297 - 10 - logoH, logoW, logoH);
  setFont(doc, 7.5, 'normal', MUTED);
  doc.text(`What you send goes to the property manager through Assetta. Privacy: ${host}/privacy`, PAGE_W - MARGIN, 297 - 12, {
    align: 'right',
  });

  return doc;
}
