/**
 * Server-only. Reads and changes the manager's applications and maintenance
 * tickets. Every function works inside one account (the UID comes from a
 * verified token in the caller), and takes `db` so it runs against the
 * emulator in tests.
 *
 * Changes are limited to what the manager may decide: status, notes, urgency,
 * cost, vendor and the linked tenant. What an applicant or reporter sent is
 * never changed, matching firestore.rules.
 */
import type { DocumentSnapshot, Firestore } from 'firebase-admin/firestore';
import { QR_TRACKING } from '@/lib/qr/collections';
import { APPLICATION_STATUSES, TICKET_STATUSES, isPublicToken } from '@/lib/qr/shared';
import {
  INBOX_LIMIT,
  type ApplicationPatch,
  type Inbox,
  type InboxApplication,
  type InboxTicket,
  type RequestCounts,
  type TicketPatch,
} from '@/lib/requests/shared';
import type { TenantApplicationStatus, TicketStatus } from '@/lib/types';

export class InboxError extends Error {
  constructor(readonly reason: 'not-found' | 'no-vendor' | 'no-tenant') {
    super(reason);
  }
}

const str = (value: unknown, max = 2000) => (typeof value === 'string' ? value.slice(0, max) : '');
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** A snapshot, or a snapshot with a just-saved change applied: only the id and data are read. */
type DocLike = Pick<DocumentSnapshot, 'id' | 'data'>;

function toApplication(doc: DocLike): InboxApplication {
  const d = doc.data() ?? {};
  const status = APPLICATION_STATUSES.includes(d.status) ? (d.status as TenantApplicationStatus) : 'new';
  return {
    id: doc.id,
    propertyId: str(d.propertyId, 128),
    propertyName: str(d.propertyName, 120),
    reference: str(d.reference, 20),
    name: str(d.name, 80),
    phone: str(d.phone, 24),
    email: str(d.email, 120),
    desiredUnit: str(d.desiredUnit, 80),
    moveInDate: str(d.moveInDate, 10),
    occupants: num(d.occupants),
    message: str(d.message),
    waitingList: d.waitingList === true,
    consentAt: str(d.consentAt, 40),
    adultConfirmed: d.adultConfirmed === true,
    source: 'qr',
    status,
    createdAt: str(d.createdAt, 40),
    updatedAt: str(d.updatedAt, 40),
    ...(typeof d.tenantId === 'string' ? { tenantId: d.tenantId } : {}),
    notes: str(d.notes),
    repeats: num(d.repeats),
    ...(typeof d.lastRepeatAt === 'string' ? { lastRepeatAt: d.lastRepeatAt } : {}),
  };
}

function toTicket(doc: DocLike): InboxTicket {
  const d = doc.data() ?? {};
  return {
    id: doc.id,
    propertyId: str(d.propertyId, 128),
    propertyName: str(d.propertyName, 120),
    source: d.source === 'qr' ? 'qr' : 'manual',
    reference: str(d.reference, 20),
    kind: d.kind === 'complaint' ? 'complaint' : 'maintenance',
    category: str(d.category, 60),
    urgency: d.urgency === 'emergency' || d.urgency === 'high' ? d.urgency : 'normal',
    description: str(d.description),
    status: TICKET_STATUSES.includes(d.status) ? (d.status as TicketStatus) : 'open',
    cost: num(d.cost),
    unit: str(d.unit, 60),
    reporterName: str(d.reporterName, 80),
    reporterPhone: str(d.reporterPhone, 24),
    verified: d.verified === true,
    ...(typeof d.tenantId === 'string' ? { tenantId: d.tenantId } : {}),
    ...(typeof d.assignedVendorId === 'string' && d.assignedVendorId ? { assignedVendorId: d.assignedVendorId } : {}),
    ...(typeof d.repeatOf === 'string' ? { repeatOf: d.repeatOf } : {}),
    notes: str(d.notes),
    createdAt: str(d.createdAt, 40),
    updatedAt: str(d.updatedAt || d.createdAt, 40),
  };
}

const account = (db: Firestore, uid: string) => db.collection('users').doc(uid);

/** The newest applications and tickets, and the vendors a ticket can go to. */
export async function loadInbox(db: Firestore, uid: string): Promise<Inbox> {
  const user = account(db, uid);
  const [applications, tickets, vendors] = await Promise.all([
    user.collection('tenant_applications').orderBy('createdAt', 'desc').limit(INBOX_LIMIT).get(),
    user.collection('maintenance_tickets').orderBy('createdAt', 'desc').limit(INBOX_LIMIT).get(),
    user.collection('vendors').limit(200).get(),
  ]);
  return {
    applications: applications.docs.map(toApplication),
    tickets: tickets.docs.map(toTicket),
    vendors: vendors.docs.map((doc) => ({ id: doc.id, name: str(doc.data().name, 80) || 'Vendor', category: str(doc.data().category, 60) })),
  };
}

/** New applications and tickets not yet looked at, for the badge in the navigation. Equality filters only. */
export async function countNewRequests(db: Firestore, uid: string): Promise<RequestCounts> {
  const user = account(db, uid);
  const [applications, tickets] = await Promise.all([
    user.collection('tenant_applications').where('status', '==', 'new').count().get(),
    user.collection('maintenance_tickets').where('status', '==', 'open').count().get(),
  ]);
  return { applications: applications.data().count, tickets: tickets.data().count };
}

export async function updateApplication(db: Firestore, uid: string, id: string, patch: ApplicationPatch, now = new Date()): Promise<InboxApplication> {
  const ref = account(db, uid).collection('tenant_applications').doc(id);
  return db.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new InboxError('not-found');
    tx.update(ref, { ...patch, updatedAt: now.toISOString() });
    return toApplication({ id, data: () => ({ ...snapshot.data(), ...patch, updatedAt: now.toISOString() }) });
  });
}

/** Marks an application approved once the manager has added the tenant, and links them. */
export async function approveApplication(db: Firestore, uid: string, id: string, tenantId: string, now = new Date()): Promise<InboxApplication> {
  const user = account(db, uid);
  const ref = user.collection('tenant_applications').doc(id);
  const tenantRef = user.collection('tenants').doc(tenantId);
  return db.runTransaction(async (tx) => {
    const [snapshot, tenant] = await tx.getAll(ref, tenantRef);
    if (!snapshot.exists) throw new InboxError('not-found');
    if (!tenant.exists) throw new InboxError('no-tenant');
    const change = { status: 'approved', tenantId, updatedAt: now.toISOString() };
    tx.update(ref, change);
    return toApplication({ id, data: () => ({ ...snapshot.data(), ...change }) });
  });
}

export async function updateTicket(db: Firestore, uid: string, id: string, patch: TicketPatch, now = new Date()): Promise<InboxTicket> {
  const user = account(db, uid);
  const ref = user.collection('maintenance_tickets').doc(id);
  const { assignedVendorId, ...rest } = patch;
  return db.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new InboxError('not-found');
    if (assignedVendorId) {
      const vendor = await tx.get(user.collection('vendors').doc(assignedVendorId));
      if (!vendor.exists) throw new InboxError('no-vendor');
    }
    const change: Record<string, unknown> = { ...rest, updatedAt: now.toISOString() };
    if (assignedVendorId !== undefined) change.assignedVendorId = assignedVendorId ?? '';
    tx.update(ref, change);
    return toTicket({ id, data: () => ({ ...snapshot.data(), ...change }) });
  });
}

export async function deleteApplication(db: Firestore, uid: string, id: string): Promise<void> {
  await account(db, uid).collection('tenant_applications').doc(id).delete();
}

/** Deletes the ticket and its tracking link, so the reporter's link shows the neutral page. */
export async function deleteTicket(db: Firestore, uid: string, id: string): Promise<void> {
  const ref = account(db, uid).collection('maintenance_tickets').doc(id);
  await db.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) return;
    const token = snapshot.data()?.trackingToken;
    if (isPublicToken(token)) {
      const link = db.collection(QR_TRACKING).doc(token);
      const linked = await tx.get(link);
      if (linked.data()?.ownerUid === uid) tx.delete(link);
    }
    tx.delete(ref);
  });
}
