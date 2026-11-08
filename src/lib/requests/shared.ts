/**
 * The Requests inbox: what the manager screens show and what changes they may
 * send. Pure (zod, no Firebase), so the checks are unit-tested directly.
 */
import { z } from 'zod';
import { APPLICATION_STATUSES, QR_LIMITS, TICKET_STATUSES } from '@/lib/qr/shared';
import type { TenantApplication, TenantApplicationStatus, TicketKind, TicketStatus, TicketUrgency, Vendor } from '@/lib/types';

/** Most recent items loaded into the inbox, per list. */
export const INBOX_LIMIT = 300;

/** An application as the inbox shows it: plain JSON, no Firestore types. */
export type InboxApplication = Omit<TenantApplication, 'expireAt' | 'qrToken'>;

export type InboxTicket = {
  id: string;
  propertyId: string;
  propertyName: string;
  source: 'qr' | 'manual';
  reference: string;
  kind: TicketKind;
  category: string;
  urgency: TicketUrgency;
  description: string;
  status: TicketStatus;
  cost: number;
  unit: string;
  reporterName: string;
  reporterPhone: string;
  /** True only when the reporter's phone matched a tenant at the property. */
  verified: boolean;
  tenantId?: string;
  assignedVendorId?: string;
  repeatOf?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type InboxVendor = Pick<Vendor, 'id' | 'name' | 'category'>;

export type Inbox = { applications: InboxApplication[]; tickets: InboxTicket[]; vendors: InboxVendor[] };

export type RequestCounts = { applications: number; tickets: number };

const notes = z.string().trim().max(QR_LIMITS.notes, 'Notes are too long.');

export const applicationPatchSchema = z
  .object({
    status: z.enum(APPLICATION_STATUSES as [TenantApplicationStatus, ...TenantApplicationStatus[]]).optional(),
    notes: notes.optional(),
  })
  .strict();

export const ticketPatchSchema = z
  .object({
    status: z.enum(TICKET_STATUSES as [TicketStatus, ...TicketStatus[]]).optional(),
    urgency: z.enum(['emergency', 'high', 'normal']).optional(),
    cost: z.number().finite().min(0, 'Cost cannot be negative.').max(100_000_000, 'Cost is too large.').optional(),
    /** A vendor in this account, or null to clear. */
    assignedVendorId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).nullable().optional(),
    notes: notes.optional(),
  })
  .strict();

export type ApplicationPatch = z.infer<typeof applicationPatchSchema>;
export type TicketPatch = z.infer<typeof ticketPatchSchema>;

/** Firestore document IDs as the client sends them. Anything else is refused before a read. */
export function isDocId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

export type InboxFilter = { propertyId: string | 'all'; status: string | 'all' };

export function filterItems<T extends { propertyId: string; status: string }>(items: T[], filter: InboxFilter): T[] {
  return items.filter(
    (item) => (filter.propertyId === 'all' || item.propertyId === filter.propertyId) && (filter.status === 'all' || item.status === filter.status)
  );
}

/** Emergencies first, then urgent, then the rest; newest first within each. Resolved last. */
export function sortTickets(tickets: InboxTicket[]): InboxTicket[] {
  const rank = (ticket: InboxTicket) => (ticket.status === 'resolved' ? 3 : ticket.urgency === 'emergency' ? 0 : ticket.urgency === 'high' ? 1 : 2);
  return [...tickets].sort((a, b) => rank(a) - rank(b) || b.createdAt.localeCompare(a.createdAt));
}

/**
 * Splits +260971234567 into the country's dial code and the local digits, for
 * forms that take them separately. Picks the longest dial code that matches.
 */
export function splitPhone(phone: string, dialCodes: string[]): { dialCode: string; local: string } {
  const digits = `+${phone.replace(/[^\d]/g, '')}`;
  const match = [...dialCodes].sort((a, b) => b.length - a.length).find((code) => digits.startsWith(code));
  return match ? { dialCode: match, local: digits.slice(match.length) } : { dialCode: '+260', local: digits.replace(/^\+/, '') };
}
