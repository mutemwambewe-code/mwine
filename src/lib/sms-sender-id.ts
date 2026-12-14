/**
 * Validation and status rules for custom alphanumeric SMS sender IDs in Zambia.
 *
 * Zambian carriers (MTN, Airtel, Zamtel) accept 3–11 character alphanumeric
 * sender names registered with business documentation. Names must never imitate
 * banks, mobile money networks, government bodies, or Mwine/PropBot itself.
 */

export const DEFAULT_DISPLAY_SENDER_ID = 'PropBot';
export const MIN_SENDER_ID_LENGTH = 3;
export const MAX_SENDER_ID_LENGTH = 11;

export type SenderIdRequestStatus = 'submitted' | 'in_review' | 'approved' | 'declined';

export type SenderIdRequestRecord = {
  uid: string;
  requestedName: string;
  approvedSenderId?: string | null;
  businessName: string;
  pacraNumber: string;
  justification: string;
  documentConfirmation: boolean;
  status: SenderIdRequestStatus;
  declineReason?: string;
  createdAt: string;
  updatedAt: string;
};

const RESERVED_OR_IMPERSONATED = [
  'mtn',
  'momo',
  'airtel',
  'zamtel',
  'lenco',
  'broadpay',
  'zanaco',
  'stanbic',
  'fnb',
  'absa',
  'stanchart',
  'indo',
  'atlasmara',
  'boz',
  'zra',
  'pacra',
  'napsa',
  'zicta',
  'police',
  'gov',
  'grz',
  'mwine',
  'propbot',
  'assetta',
];

export type SenderIdValidation =
  | { ok: true; cleaned: string }
  | { ok: false; error: string };

export function validateSenderIdName(raw: unknown): SenderIdValidation {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Enter the sender name you would like tenants to see.' };
  }
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length < MIN_SENDER_ID_LENGTH || cleaned.length > MAX_SENDER_ID_LENGTH) {
    return {
      ok: false,
      error: `Sender names must be between ${MIN_SENDER_ID_LENGTH} and ${MAX_SENDER_ID_LENGTH} characters.`,
    };
  }
  if (!/^[A-Za-z0-9 ]+$/.test(cleaned) || !/[A-Za-z]/.test(cleaned)) {
    return {
      ok: false,
      error: 'Use letters and numbers only (with at least one letter, no symbols).',
    };
  }
  // Numeric-only or phone-like sender IDs are rejected by Zambian carriers.
  const compact = cleaned.toLowerCase().replace(/\s+/g, '');
  if (RESERVED_OR_IMPERSONATED.some((blocked) => compact === blocked || compact.includes(blocked))) {
    return {
      ok: false,
      error: 'Sender names cannot imitate mobile money networks, banks, public agencies, or Mwine.',
    };
  }
  return { ok: true, cleaned };
}

/** True when an Africa's Talking error looks like a network/provider outage rather than an invalid phone number. */
export function isTransientSmsOutage(errorOrMessage: unknown): boolean {
  const text = String(errorOrMessage ?? '').toLowerCase();
  return (
    text.includes('econnrefused') ||
    text.includes('etimedout') ||
    text.includes('enotfound') ||
    text.includes('econnreset') ||
    text.includes('timeout') ||
    text.includes('timed out') ||
    text.includes('fetch failed') ||
    text.includes('network') ||
    text.includes('502') ||
    text.includes('503') ||
    text.includes('504') ||
    text.includes('service unavailable') ||
    text.includes('gateway')
  );
}
