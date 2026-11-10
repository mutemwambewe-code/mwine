/**
 * How tenants reach their landlord or manager: shown on every tenant email and
 * on invoice and message PDFs. Pure, so it is unit-tested and usable in the
 * browser (PDFs) and on the server (emails).
 *
 * Saved per landlord in the server-only landlord_contacts/{uid} collection,
 * written only by the saveLandlordContact action, which tells the owner about
 * every change, as rent payment details do, because a swapped number on a
 * tenant email is a fraud risk. Unset fields fall back to the profile name, the
 * profile phone and the verified login email.
 */
import { escapeHtml } from '@/lib/html';
import { displayPhone, phoneKey } from '@/lib/phone';

export const LANDLORD_CONTACTS = 'landlord_contacts';

export type LandlordContact = {
  /** The name tenants know, such as "Mwila Properties". */
  name: string;
  phone?: string;
  email?: string;
  /** An office or postal address. */
  address?: string;
  /** When tenants can call, such as "Mon to Fri, 8:00 to 17:00". */
  hours?: string;
};

export type SavedLandlordContact = { businessName: string; phone: string; email: string; address: string; hours: string };

export const EMPTY_SAVED_CONTACT: SavedLandlordContact = { businessName: '', phone: '', email: '', address: '', hours: '' };

export const CONTACT_LIMITS = { businessName: 80, address: 160, hours: 80, email: 120 } as const;

const EMAIL_PATTERN = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/** Printable text only: no control characters or angle brackets, single spaces. */
function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

export type ContactCheck = { ok: true; value: SavedLandlordContact } | { ok: false; field: keyof SavedLandlordContact; message: string };

/** Checks what a landlord typed. Empty fields are allowed and fall back to the account's details. */
export function checkLandlordContact(input: unknown): ContactCheck {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const typedPhone = clean(raw.phone, 24);
  const phone = typedPhone ? phoneKey(typedPhone) : '';
  if (typedPhone && !phone) return { ok: false, field: 'phone', message: 'Enter a phone number, such as 0971 234 567.' };
  const email = clean(raw.email, CONTACT_LIMITS.email).toLowerCase();
  if (email && !EMAIL_PATTERN.test(email)) return { ok: false, field: 'email', message: 'Enter a valid email address, or leave it blank.' };
  return {
    ok: true,
    value: {
      businessName: clean(raw.businessName, CONTACT_LIMITS.businessName),
      phone,
      email,
      address: clean(raw.address, CONTACT_LIMITS.address),
      hours: clean(raw.hours, CONTACT_LIMITS.hours),
    },
  };
}

/** What tenants see: the saved details, filled in from the account where blank. */
export function resolveLandlordContact(
  saved: unknown,
  fallback: { name: string; phone?: string | null; email?: string | null }
): LandlordContact {
  const check = checkLandlordContact(saved);
  const value = check.ok ? check.value : EMPTY_SAVED_CONTACT;
  const phone = value.phone || phoneKey(fallback.phone ?? '');
  const email = value.email || (fallback.email ?? '');
  return {
    name: value.businessName || fallback.name,
    ...(phone ? { phone } : {}),
    ...(email ? { email } : {}),
    ...(value.address ? { address: value.address } : {}),
    ...(value.hours ? { hours: value.hours } : {}),
  };
}

/** Plain lines for PDFs: "Phone: +260 97 123 4567". */
export function landlordContactLines(contact: LandlordContact | undefined): string[] {
  if (!contact) return [];
  return [
    contact.phone ? `Phone: ${displayPhone(contact.phone)}` : '',
    contact.email ? `Email: ${contact.email}` : '',
    contact.address ? contact.address : '',
    contact.hours ? `Hours: ${contact.hours}` : '',
  ].filter(Boolean);
}

/** The "Contact" panel at the foot of a tenant email. Every value is escaped. */
export function landlordContactHtml(contact: LandlordContact | undefined): string {
  if (!contact || (!contact.phone && !contact.email && !contact.address)) return '';
  const row = (label: string, html: string) =>
    `<tr><td style="padding:3px 14px 3px 0;color:#64748B;font-size:13px;white-space:nowrap;vertical-align:top;">${label}</td><td style="padding:3px 0;font-size:14px;font-weight:600;color:#0F172A;">${html}</td></tr>`;
  const rows = [
    contact.phone ? row('Phone', `<a href="tel:${escapeHtml(contact.phone)}" style="color:#00144A;text-decoration:none;">${escapeHtml(displayPhone(contact.phone))}</a>`) : '',
    contact.email ? row('Email', `<a href="mailto:${escapeHtml(contact.email)}" style="color:#00144A;text-decoration:none;">${escapeHtml(contact.email)}</a>`) : '',
    contact.address ? row('Address', escapeHtml(contact.address)) : '',
    contact.hours ? row('Hours', escapeHtml(contact.hours)) : '',
  ].join('');
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:26px 0 4px 0;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;">
  <tr><td style="padding:16px 18px;">
    <div style="font-size:11px;font-weight:600;letter-spacing:0.8px;text-transform:uppercase;color:#64748B;margin:0 0 8px 0;">Contact ${escapeHtml(contact.name)}</div>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0">${rows}</table>
  </td></tr>
</table>`;
}
