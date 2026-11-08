/** The Requests inbox against the Firestore emulator (`bun run test:emulator`). */
import { beforeAll, describe, expect, test } from 'bun:test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  InboxError,
  approveApplication,
  countNewRequests,
  deleteApplication,
  deleteTicket,
  loadInbox,
  updateApplication,
  updateTicket,
} from '@/lib/requests/inbox';

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run with `bun run test:emulator`.');

const app = getApps()[0] ?? initializeApp({ projectId: 'demo-assetta' });
const db: Firestore = getFirestore(app);
const A = 'inboxOwnerA';
const B = 'inboxOwnerB';
const NOW = new Date('2026-11-08T12:00:00Z');
const TRACK = 'TrackTokenForInbox0001';

const user = (uid: string) => db.collection('users').doc(uid);

beforeAll(async () => {
  const a = user(A);
  await a.collection('tenant_applications').doc('app1').set({
    source: 'qr', propertyId: 'p1', propertyName: 'Lilac Court', qrToken: 'secretQrToken', reference: 'AST-AAAAA', name: 'Applicant One',
    phone: '+260971234567', email: '', desiredUnit: '2 bed', moveInDate: '2026-12-01', occupants: 2, message: 'Hi', waitingList: false,
    consentAt: '2026-11-01T00:00:00.000Z', status: 'new', createdAt: '2026-11-01T00:00:00.000Z', expireAt: new Date('2028-05-01'),
  });
  await a.collection('tenant_applications').doc('app2').set({ name: 'Applicant Two', status: 'declined', propertyId: 'p1', createdAt: '2026-11-02T00:00:00.000Z' });
  await a.collection('maintenance_tickets').doc('t1').set({
    source: 'qr', propertyId: 'p1', propertyName: 'Lilac Court', reference: 'AST-BBBBB', trackingToken: TRACK, kind: 'maintenance', category: 'Plumbing',
    urgency: 'emergency', description: 'Burst pipe', status: 'open', cost: 0, unit: 'Flat 1', reporterName: 'Res', reporterPhone: '+260977000000',
    verified: false, photos: [], createdAt: '2026-11-03T00:00:00.000Z', updatedAt: '2026-11-03T00:00:00.000Z',
  });
  await a.collection('maintenance_tickets').doc('t2').set({ source: 'qr', propertyId: 'p1', category: 'Noise', status: 'resolved', createdAt: '2026-11-04T00:00:00.000Z' });
  await a.collection('vendors').doc('v1').set({ name: 'Banda Plumbing', category: 'Plumbing', phone: '0970000000' });
  await a.collection('tenants').doc('ten1').set({ name: 'Applicant One', propertyId: 'p1' });
  await db.collection('qr_tracking').doc(TRACK).set({ ownerUid: A, ticketId: 't1' });
  await user(B).collection('tenants').doc('tenB').set({ name: 'B tenant' });
  await user(B).collection('vendors').doc('vB').set({ name: 'B vendor' });
});

describe('loadInbox', () => {
  test("loads one account's applications, tickets and vendors, newest first, without tokens or Firestore types", async () => {
    const inbox = await loadInbox(db, A);
    expect(inbox.applications.map((a) => a.id)).toEqual(['app2', 'app1']);
    expect(inbox.tickets.map((t) => t.id)).toEqual(['t2', 't1']);
    expect(inbox.vendors).toEqual([{ id: 'v1', name: 'Banda Plumbing', category: 'Plumbing' }]);
    const text = JSON.stringify(inbox);
    expect(text).not.toContain('secretQrToken');
    expect(text).not.toContain(TRACK);
    expect(inbox.applications[1]).not.toHaveProperty('expireAt');
    expect(inbox.tickets[1]).toMatchObject({ urgency: 'emergency', verified: false, reporterPhone: '+260977000000', unit: 'Flat 1' });
  });

  test('another account sees none of it', async () => {
    const inbox = await loadInbox(db, B);
    expect(inbox.applications).toEqual([]);
    expect(inbox.tickets).toEqual([]);
  });

  test('counts new applications and tickets not yet picked up', async () => {
    expect(await countNewRequests(db, A)).toEqual({ applications: 1, tickets: 1 });
    expect(await countNewRequests(db, B)).toEqual({ applications: 0, tickets: 0 });
  });
});

describe('changes', () => {
  test('a ticket takes status, cost, vendor and notes, and its last update changes', async () => {
    const ticket = await updateTicket(db, A, 't1', { status: 'in_progress', cost: 450, assignedVendorId: 'v1', notes: 'Booked' }, NOW);
    expect(ticket).toMatchObject({ status: 'in_progress', cost: 450, assignedVendorId: 'v1', notes: 'Booked', updatedAt: NOW.toISOString() });
    const saved = (await user(A).collection('maintenance_tickets').doc('t1').get()).data();
    expect(saved).toMatchObject({ status: 'in_progress', cost: 450, assignedVendorId: 'v1', description: 'Burst pipe', reporterPhone: '+260977000000' });
    expect(await countNewRequests(db, A)).toEqual({ applications: 1, tickets: 0 });
  });

  test('clearing the vendor removes it', async () => {
    expect(await updateTicket(db, A, 't1', { assignedVendorId: null }, NOW)).not.toHaveProperty('assignedVendorId');
  });

  test("a vendor from another account cannot be assigned", async () => {
    await expect(updateTicket(db, A, 't1', { assignedVendorId: 'vB' }, NOW)).rejects.toEqual(new InboxError('no-vendor'));
  });

  test("another account cannot change, approve or delete these requests", async () => {
    await expect(updateTicket(db, B, 't1', { status: 'resolved' })).rejects.toEqual(new InboxError('not-found'));
    await expect(updateApplication(db, B, 'app1', { status: 'declined' })).rejects.toEqual(new InboxError('not-found'));
    await expect(approveApplication(db, B, 'app1', 'tenB')).rejects.toEqual(new InboxError('not-found'));
    await deleteTicket(db, B, 't1');
    await deleteApplication(db, B, 'app1');
    expect((await user(A).collection('maintenance_tickets').doc('t1').get()).exists).toBe(true);
    expect((await user(A).collection('tenant_applications').doc('app1').get()).exists).toBe(true);
    expect((await db.collection('qr_tracking').doc(TRACK).get()).exists).toBe(true);
  });

  test('an application takes status and notes', async () => {
    expect(await updateApplication(db, A, 'app1', { status: 'contacted', notes: 'Viewing on Friday' }, NOW)).toMatchObject({
      status: 'contacted',
      notes: 'Viewing on Friday',
      name: 'Applicant One',
    });
  });

  test('approving needs a tenant in this account, then links them', async () => {
    await expect(approveApplication(db, A, 'app1', 'tenB')).rejects.toEqual(new InboxError('no-tenant'));
    expect(await approveApplication(db, A, 'app1', 'ten1', NOW)).toMatchObject({ status: 'approved', tenantId: 'ten1' });
  });

  test("deleting a ticket also ends the reporter's tracking link", async () => {
    await deleteTicket(db, A, 't1');
    expect((await user(A).collection('maintenance_tickets').doc('t1').get()).exists).toBe(false);
    expect((await db.collection('qr_tracking').doc(TRACK).get()).exists).toBe(false);
  });

  test('deleting an application removes it', async () => {
    await deleteApplication(db, A, 'app2');
    expect((await user(A).collection('tenant_applications').doc('app2').get()).exists).toBe(false);
  });
});
