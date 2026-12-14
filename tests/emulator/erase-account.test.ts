/** Account erasure (s60) against the Firestore emulator (`bun run test:emulator`). */
import { beforeAll, describe, expect, test } from 'bun:test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { ERASED_COLLECTIONS, eraseAccount } from '@/lib/erase-account';

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run with `bun run test:emulator`.');

const app = getApps()[0] ?? initializeApp({ projectId: 'demo-assetta' });
const db: Firestore = getFirestore(app);
const A = 'eraseOwnerAlpha01';
const B = 'eraseOwnerBravo02';

/** One record in every place an account's data lives, for `uid`. */
async function seed(uid: string, tag: string) {
  const user = db.collection('users').doc(uid);
  await user.set({ name: `Owner ${tag}`, email: `${tag}@example.com`, deletion_requested_at: '2026-11-09T00:00:00Z' });
  await user.collection('tenants').doc('t1').set({ name: 'Tenant', phone: '+260971111111' });
  await user.collection('properties').doc('p1').set({ name: 'Court', units: 1 });
  await user.collection('maintenance_tickets').doc('m1').set({ reporterName: 'Reporter', reporterPhone: '+260972222222' });
  await user.collection('tenant_applications').doc('a1').set({ name: 'Applicant', phone: '+260973333333' });
  await user.collection('tenants').doc('t1').collection('notes').doc('n1').set({ text: 'nested' });

  const top: [string, string, object][] = [
    ['billing_profiles', uid, { tier: 'pro' }],
    ['usage', `${uid}_2026-11`, { sms: 3 }],
    ['trial_grants', uid, { at: 'x' }],
    ['zra_connections', uid, { tpin: '1000000000' }],
    ['zra_device_claims', `tpin_${tag}_serial`, { uid }],
    ['smart_invoices', `${uid}_inv1`, { uid }],
    ['automation_settings', uid, { any: true }],
    ['automation_sends', `${uid}_t1_before_due:2026-11-01`, { status: 'sent' }],
    ['sms_messages', `provider-${tag}`, { uid, logId: 'l1' }],
    ['sms_contacts', `contact-${tag}`, { uid, tenantId: 't1' }],
    ['email_documents', `doc-${tag}`, { uid, kind: 'invoice' }],
    ['qr_codes', `code-${tag}`, { ownerUid: uid, status: 'active' }],
    ['qr_slots', `${uid}:p1:report`, { token: `code-${tag}` }],
    ['qr_tracking', `track-${tag}`, { ownerUid: uid, ticketId: 'm1' }],
    ['request_alerts', uid, { phone: '+260974444444' }],
    ['landlord_contacts', uid, { phone: '+260975555555' }],
    ['invoice_branding', uid, { enabled: true, accentColor: '#00144A' }],
    ['sender_id_requests', uid, { requestedName: 'KabweEst', status: 'submitted' }],
    ['sms_queue', `queue-${tag}`, { uid, status: 'queued' }],
    ['team_members', `${uid}_mem1`, { ownerUid: uid, role: 'manager' }],
    ['account_audit_logs', `${uid}_aud1`, { ownerUid: uid, action: 'member_invited' }],
    ['tenant_otps', `otp-${tag}`, { ownerUid: uid, tenantId: 't1' }],
    ['tenant_sessions', `sess-${tag}`, { ownerUid: uid, tenantId: 't1' }],
  ];
  for (const [collection, id, data] of top) await db.collection(collection).doc(id).set(data);
  await db.collection('payments').doc(`pay-${tag}`).set({ userId: uid, amount: 999, mobileNumber: '0970000000', provider: 'MTN', reference: `pay-${tag}` });
}

const exists = async (path: string) => (await db.doc(path).get()).exists;

beforeAll(async () => {
  await seed(A, 'alpha');
  await seed(B, 'bravo');
});

describe('eraseAccount', () => {
  test('refuses anything that is not a plain account ID', async () => {
    for (const bad of ['', 'short', 'eraseOwner_Alpha01', 'users/eraseOwnerAlpha01', '../eraseOwnerAlpha01']) {
      await expect(eraseAccount(db, bad, { dryRun: true })).rejects.toThrow();
    }
  });

  test('a dry run finds a record in every collection and changes nothing', async () => {
    const report = await eraseAccount(db, A, { dryRun: true });
    expect(report.erased).toBe(false);
    for (const name of Object.keys(ERASED_COLLECTIONS)) expect(report.found[name]).toBe(1);
    expect(report.found.users).toBe(1);
    expect(report.found['users/tenants']).toBe(1);
    expect(report.paymentsKept).toBe(1);
    expect(await exists(`users/${A}`)).toBe(true);
    expect(await exists(`qr_codes/code-alpha`)).toBe(true);
  });

  test('erasing removes everything of that account, keeps its payments without personal details, and leaves others alone', async () => {
    const report = await eraseAccount(db, A, { dryRun: false });
    expect(report.erased).toBe(true);

    for (const path of [
      `users/${A}`, `users/${A}/tenants/t1`, `users/${A}/tenants/t1/notes/n1`, `users/${A}/maintenance_tickets/m1`, `users/${A}/tenant_applications/a1`,
      `billing_profiles/${A}`, `usage/${A}_2026-11`, `trial_grants/${A}`, `zra_connections/${A}`, 'zra_device_claims/tpin_alpha_serial',
      `smart_invoices/${A}_inv1`, `automation_settings/${A}`, `automation_sends/${A}_t1_before_due:2026-11-01`, 'sms_messages/provider-alpha',
      'sms_contacts/contact-alpha', 'email_documents/doc-alpha', 'qr_codes/code-alpha', `qr_slots/${A}:p1:report`, 'qr_tracking/track-alpha',
      `request_alerts/${A}`, `landlord_contacts/${A}`,
      `invoice_branding/${A}`, `sender_id_requests/${A}`, 'sms_queue/queue-alpha',
      `team_members/${A}_mem1`, `account_audit_logs/${A}_aud1`, 'tenant_otps/otp-alpha', 'tenant_sessions/sess-alpha',
    ]) {
      expect({ path, exists: await exists(path) }).toEqual({ path, exists: false });
    }

    const payment = (await db.doc('payments/pay-alpha').get()).data();
    expect(payment).toMatchObject({ userId: A, amount: 999, reference: 'pay-alpha' });
    expect(payment?.mobileNumber).toBeUndefined();
    expect(payment?.provider).toBeUndefined();
    expect(typeof payment?.accountErasedAt).toBe('string');

    // The other account is untouched.
    const again = await eraseAccount(db, B, { dryRun: true });
    for (const name of Object.keys(ERASED_COLLECTIONS)) expect(again.found[name]).toBe(1);
    expect((await db.doc('payments/pay-bravo').get()).data()?.mobileNumber).toBe('0970000000');
    expect(await exists(`users/${B}/tenants/t1`)).toBe(true);
  });

  test('erasing again finds nothing left', async () => {
    const report = await eraseAccount(db, A, { dryRun: true });
    expect(Object.values(report.found).every((count) => count === 0)).toBe(true);
  });
});
