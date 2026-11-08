import { describe, expect, test } from 'bun:test';
import {
  applicationPatchSchema,
  filterItems,
  isDocId,
  sortTickets,
  splitPhone,
  ticketPatchSchema,
  type InboxTicket,
} from '@/lib/requests/shared';

describe('patch checks', () => {
  test('a manager can change status, urgency, cost, vendor and notes on a ticket', () => {
    expect(ticketPatchSchema.safeParse({ status: 'in_progress', urgency: 'high', cost: 250.5, assignedVendorId: 'v1', notes: ' Plumber booked ' }).success).toBe(true);
    expect(ticketPatchSchema.safeParse({ assignedVendorId: null }).success).toBe(true);
  });

  test.each([
    ['what the reporter wrote', { description: 'Nothing wrong' }],
    ['the reporter phone', { reporterPhone: '+260970000000' }],
    ['the verified flag', { verified: true }],
    ['the property', { propertyId: 'other' }],
    ['an unknown status', { status: 'done' }],
    ['a negative cost', { cost: -1 }],
    ['an endless cost', { cost: Infinity }],
    ['a vendor path', { assignedVendorId: '../users/x' }],
    ['long notes', { notes: 'x'.repeat(2001) }],
  ])('a ticket change to %s is refused', (_, patch) => {
    expect(ticketPatchSchema.safeParse(patch).success).toBe(false);
  });

  test('applications take status and notes only', () => {
    expect(applicationPatchSchema.safeParse({ status: 'contacted', notes: 'Called on Monday' }).success).toBe(true);
    expect(applicationPatchSchema.safeParse({ phone: '+260970000000' }).success).toBe(false);
    expect(applicationPatchSchema.safeParse({ tenantId: 't1' }).success).toBe(false);
    expect(applicationPatchSchema.safeParse({ status: 'hired' }).success).toBe(false);
  });

  test('document IDs are plain IDs', () => {
    expect(isDocId('AbC_12-x')).toBe(true);
    for (const bad of ['', 'a/b', '../x', 'x'.repeat(129), 7, null]) expect(isDocId(bad)).toBe(false);
  });
});

const ticket = (id: string, change: Partial<InboxTicket>): InboxTicket => ({
  id, propertyId: 'p1', propertyName: 'P', source: 'qr', reference: '', kind: 'maintenance', category: 'Plumbing', urgency: 'normal',
  description: '', status: 'open', cost: 0, unit: '', reporterName: '', reporterPhone: '', verified: false, notes: '',
  createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '', ...change,
});

test('emergencies come first, then urgent, then newest; resolved last', () => {
  const sorted = sortTickets([
    ticket('old', {}),
    ticket('new', { createdAt: '2026-11-05T00:00:00.000Z' }),
    ticket('urgent', { urgency: 'high' }),
    ticket('done', { urgency: 'emergency', status: 'resolved' }),
    ticket('fire', { urgency: 'emergency' }),
  ]);
  expect(sorted.map((t) => t.id)).toEqual(['fire', 'urgent', 'new', 'old', 'done']);
});

test('filters by property and status', () => {
  const items = [ticket('a', {}), ticket('b', { propertyId: 'p2' }), ticket('c', { status: 'resolved' })];
  expect(filterItems(items, { propertyId: 'p1', status: 'all' }).map((t) => t.id)).toEqual(['a', 'c']);
  expect(filterItems(items, { propertyId: 'all', status: 'resolved' }).map((t) => t.id)).toEqual(['c']);
});

test('splitPhone separates the dial code from the local number', () => {
  const codes = ['+260', '+254', '+1', '+1264'];
  expect(splitPhone('+260971234567', codes)).toEqual({ dialCode: '+260', local: '971234567' });
  expect(splitPhone('+254712345678', codes)).toEqual({ dialCode: '+254', local: '712345678' });
  expect(splitPhone('+12645551234', codes)).toEqual({ dialCode: '+1264', local: '5551234' });
});
