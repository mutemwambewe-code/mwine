/**
 * QR code constants and checks shared by the server, the public pages and the
 * manager screens. Pure: no Firebase and no Node-only APIs, so it is safe to
 * import anywhere.
 *
 * The status lists below are repeated in firestore.rules, and a test checks the
 * two stay the same.
 */
import type { QrCodeType, TenantApplicationStatus, TicketKind, TicketStatus, TicketUrgency } from '@/lib/types';

/**
 * QR and tracking tokens are 128 random bits, written as 22 base64url
 * characters. Anything else is rejected before a database read.
 */
const PUBLIC_TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;

export function isPublicToken(value: unknown): value is string {
  return typeof value === 'string' && PUBLIC_TOKEN_PATTERN.test(value);
}

/** References read well aloud and over the phone: no 0/O, 1/I/L. */
export const REFERENCE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const REFERENCE_PATTERN = new RegExp(`^AST-[${REFERENCE_ALPHABET}]{5}$`);

export function isReference(value: unknown): value is string {
  return typeof value === 'string' && REFERENCE_PATTERN.test(value);
}

export const QR_TYPES: readonly QrCodeType[] = ['apply', 'report'];

export const QR_TYPE_COPY: Record<QrCodeType, { name: string; posterTitle: string; description: string }> = {
  apply: {
    name: 'Apply',
    posterTitle: 'Scan to apply',
    description: 'For people who want to rent here. Applications arrive in your Requests inbox.',
  },
  report: {
    name: 'Report a problem',
    posterTitle: 'Scan to report a problem',
    description: 'For residents. Repairs and complaints arrive in your Requests inbox.',
  },
};

export const TICKET_KINDS: readonly { value: TicketKind; label: string; hint: string }[] = [
  { value: 'maintenance', label: 'Maintenance', hint: 'Something is broken or needs fixing' },
  { value: 'complaint', label: 'Complaint', hint: 'Noise, security, cleanliness or another concern' },
];

export const MAINTENANCE_CATEGORIES = [
  'Plumbing',
  'Electrical',
  'Water supply',
  'Doors, windows and locks',
  'Roof, walls and floors',
  'Appliances',
  'Pests',
  'Other',
] as const;

export const COMPLAINT_CATEGORIES = ['Noise', 'Security', 'Cleanliness', 'Neighbour', 'Billing', 'Other'] as const;

export function categoriesFor(kind: TicketKind): readonly string[] {
  return kind === 'complaint' ? COMPLAINT_CATEGORIES : MAINTENANCE_CATEGORIES;
}

export const TICKET_URGENCIES: readonly { value: TicketUrgency; label: string; hint: string }[] = [
  { value: 'emergency', label: 'Emergency', hint: 'Danger to people or serious damage, such as flooding or sparking wires' },
  { value: 'high', label: 'Urgent', hint: 'Needs attention within a day' },
  { value: 'normal', label: 'Routine', hint: 'Can wait for a planned visit' },
];

/** What a reporter picks for a shared area or the grounds. Unit IDs always start with "u", so it cannot clash. */
export const UNIT_ELSEWHERE = 'elsewhere';

export const TICKET_STATUSES: readonly TicketStatus[] = ['open', 'in_progress', 'resolved'];

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Received',
  in_progress: 'In progress',
  resolved: 'Resolved',
};

export const APPLICATION_STATUSES: readonly TenantApplicationStatus[] = ['new', 'contacted', 'approved', 'declined'];

export const APPLICATION_STATUS_LABELS: Record<TenantApplicationStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  approved: 'Approved',
  declined: 'Declined',
};

/** Longest accepted values, in characters, and other form limits. */
export const QR_LIMITS = {
  name: 80,
  phone: 24,
  email: 120,
  unit: 60,
  desiredUnit: 80,
  description: 1000,
  message: 1000,
  notes: 2000,
  maxOccupants: 20,
  photos: 3,
} as const;

/**
 * Firestore deletes an application this many days (18 months) after it arrives,
 * through the TTL policy on expireAt. Section 51(1) of the Data Protection Act
 * requires personal data to be kept for at least a year after its purpose ends,
 * and an application's purpose ends once it is decided, usually within weeks.
 */
export const APPLICATION_RETENTION_DAYS = 548;

/** Duplicate-check and tracking records last this long (TTL on expireAt): over a year, for s51. */
export const QR_RECORD_RETENTION_DAYS = 400;
