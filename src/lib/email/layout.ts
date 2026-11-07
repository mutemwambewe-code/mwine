import { escapeHtml } from '@/lib/html';

/**
 * The one frame every Assetta email uses: brand wordmark, heading, body, an
 * optional button and a footer. Tables and inline styles only, because that is
 * what Gmail, Outlook and phone mail apps render reliably.
 *
 * `bodyHtml` and `footerHtml` are inserted as they are, so callers must escape
 * anything a user typed (use escapeHtml or emailParagraphs).
 */

export const EMAIL_COLORS = {
  navy: '#00144A',
  orange: '#F97420',
  ink: '#0F172A',
  body: '#334155',
  muted: '#64748B',
  line: '#E2E8F0',
  canvas: '#F4F5F7',
  panel: '#F8FAFC',
};

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** The public site address, for links and the logo. Never a relative URL. */
export function appUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (/^https:\/\/[^\s/]+/.test(raw) || /^http:\/\/localhost(:\d+)?$/.test(raw)) return raw;
  return 'https://assetta.site';
}

export function emailLogoUrl(): string {
  return `${appUrl()}/email/assetta-wordmark.png`;
}

/** Escapes plain text and turns its lines into paragraphs. */
export function emailParagraphs(text: string): string {
  return escapeHtml(text)
    .split(/\n+/)
    .filter((line) => line.trim() !== '')
    .map((line) => `<p style="margin:0 0 14px 0;">${line}</p>`)
    .join('');
}

export function emailButton(label: string, href: string): string {
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 4px 0;">
  <tr><td style="border-radius:10px;background:${EMAIL_COLORS.navy};">
    <a href="${escapeHtml(href)}" style="display:inline-block;padding:13px 22px;font-family:${FONT};font-size:14px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:10px;">${escapeHtml(label)}</a>
  </td></tr>
</table>`;
}

export type EmailLayoutOptions = {
  /** Shown in the inbox list next to the subject. Plain text. */
  preheader?: string;
  /** Small label above the heading, such as "Invoice". Plain text. */
  eyebrow?: string;
  heading: string;
  subheading?: string;
  bodyHtml: string;
  action?: { label: string; href: string };
  footerHtml?: string;
};

export function renderEmail(options: EmailLayoutOptions): string {
  const { preheader, eyebrow, heading, subheading, bodyHtml, action, footerHtml } = options;
  const c = EMAIL_COLORS;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background:${c.canvas};font-family:${FONT};color:${c.ink};-webkit-text-size-adjust:100%;">
${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>` : ''}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${c.canvas};">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background:#FFFFFF;border:1px solid ${c.line};border-radius:16px;overflow:hidden;">
      <tr><td style="padding:28px 32px 0 32px;">
        <a href="${escapeHtml(appUrl())}" style="text-decoration:none;">
          <img src="${escapeHtml(emailLogoUrl())}" width="132" height="33" alt="Assetta" style="display:block;border:0;outline:none;width:132px;height:33px;color:${c.navy};font-size:20px;font-weight:700;">
        </a>
      </td></tr>
      <tr><td style="padding:20px 32px 0 32px;">
        <div style="height:3px;width:40px;background:${c.orange};border-radius:2px;line-height:3px;font-size:0;">&nbsp;</div>
      </td></tr>
      <tr><td style="padding:18px 32px 0 32px;">
        ${eyebrow ? `<div style="font-size:12px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;color:${c.muted};margin:0 0 6px 0;">${escapeHtml(eyebrow)}</div>` : ''}
        <h1 style="margin:0;font-size:24px;line-height:1.25;font-weight:700;color:${c.navy};letter-spacing:-0.3px;">${escapeHtml(heading)}</h1>
        ${subheading ? `<p style="margin:8px 0 0 0;font-size:15px;line-height:1.5;color:${c.muted};">${escapeHtml(subheading)}</p>` : ''}
      </td></tr>
      <tr><td style="padding:24px 32px 8px 32px;font-size:15px;line-height:1.6;color:${c.body};">
        ${bodyHtml}
        ${action ? emailButton(action.label, action.href) : ''}
      </td></tr>
      <tr><td style="padding:24px 32px 28px 32px;">
        <div style="border-top:1px solid ${c.line};padding-top:18px;font-size:12px;line-height:1.6;color:${c.muted};">
          ${footerHtml ? `${footerHtml}<br>` : ''}
          Sent with <a href="${escapeHtml(appUrl())}" style="color:${c.navy};font-weight:600;text-decoration:none;">Assetta</a>, property management for Zambia.
        </div>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
