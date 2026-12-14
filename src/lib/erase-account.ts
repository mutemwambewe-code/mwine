import { FieldPath, FieldValue, type DocumentReference, type Firestore } from 'firebase-admin/firestore';

/**
 * Erases one account for a deletion request (Data Protection Act No. 3 of 2021,
 * s60): the profile and everything under it, and every server-only record that
 * points back to it. Run it through scripts/erase-account.ts, which shows what
 * it finds before anything is erased and also removes the sign-in.
 *
 * Kept on purpose:
 * - Subscription payment records, which tax law requires. Anything personal they
 *   do not need for that is removed, and they are marked with the erasure date.
 * - Hashed rate-limit and duplicate-check records (rate_limits, qr_dedupe). They
 *   hold no account ID and their TTL policy deletes them.
 *
 * Add every new collection that stores an account ID here, and to the emulator test.
 */

/** Firebase's generated IDs are letters and digits only, so `${uid}_` can never match another account's prefix. */
const UID_SHAPE = /^[A-Za-z0-9]{10,128}$/;

type Finder = (db: Firestore, uid: string) => Promise<DocumentReference[]>;

const docNamed = (collection: string): Finder => async (db, uid) => {
  const ref = db.collection(collection).doc(uid);
  return (await ref.get()).exists ? [ref] : [];
};

const docsWith = (collection: string, field: string): Finder => async (db, uid) =>
  (await db.collection(collection).where(field, '==', uid).select().get()).docs.map((doc) => doc.ref);

const docsStarting = (collection: string, separator: '_' | ':'): Finder => async (db, uid) => {
  const prefix = `${uid}${separator}`;
  const snapshot = await db
    .collection(collection)
    .where(FieldPath.documentId(), '>=', prefix)
    .where(FieldPath.documentId(), '<', `${prefix}`)
    .select()
    .get();
  return snapshot.docs.map((doc) => doc.ref);
};

/** Top-level records that belong to an account, and how each one points back to it. */
export const ERASED_COLLECTIONS: Record<string, Finder> = {
  billing_profiles: docNamed('billing_profiles'),
  usage: docsStarting('usage', '_'),
  trial_grants: docNamed('trial_grants'),
  zra_connections: docNamed('zra_connections'),
  zra_device_claims: docsWith('zra_device_claims', 'uid'),
  smart_invoices: docsWith('smart_invoices', 'uid'),
  automation_settings: docNamed('automation_settings'),
  automation_sends: docsStarting('automation_sends', '_'),
  sms_messages: docsWith('sms_messages', 'uid'),
  sms_contacts: docsWith('sms_contacts', 'uid'),
  email_documents: docsWith('email_documents', 'uid'),
  qr_codes: docsWith('qr_codes', 'ownerUid'),
  qr_slots: docsStarting('qr_slots', ':'),
  qr_tracking: docsWith('qr_tracking', 'ownerUid'),
  request_alerts: docNamed('request_alerts'),
  landlord_contacts: docNamed('landlord_contacts'),
  invoice_branding: docNamed('invoice_branding'),
  sender_id_requests: docNamed('sender_id_requests'),
  sms_queue: docsWith('sms_queue', 'uid'),
  team_members: docsWith('team_members', 'ownerUid'),
  account_audit_logs: docsWith('account_audit_logs', 'ownerUid'),
  tenant_otps: docsWith('tenant_otps', 'ownerUid'),
  tenant_sessions: docsWith('tenant_sessions', 'ownerUid'),
};

/** Payment fields that are personal and not needed for tax records. */
const PAYMENT_FIELDS_REMOVED = ['mobileNumber', 'provider', 'email', 'phone', 'customer'] as const;

export type ErasureReport = {
  /** Documents found (and, unless a dry run, erased), by collection. The profile's own collections are listed as users/… */
  found: Record<string, number>;
  /** Payment records kept for tax law, with personal fields removed. */
  paymentsKept: number;
  erased: boolean;
};

export async function eraseAccount(db: Firestore, uid: string, { dryRun }: { dryRun: boolean }): Promise<ErasureReport> {
  if (!UID_SHAPE.test(uid)) throw new Error('That does not look like an account ID.');

  const found: Record<string, number> = {};
  const userRef = db.collection('users').doc(uid);
  found.users = (await userRef.get()).exists ? 1 : 0;
  for (const sub of await userRef.listCollections()) {
    found[`users/${sub.id}`] = (await sub.count().get()).data().count;
  }

  const targets = await Promise.all(
    Object.entries(ERASED_COLLECTIONS).map(async ([name, find]) => [name, await find(db, uid)] as const)
  );
  for (const [name, refs] of targets) found[name] = refs.length;

  const payments = await db.collection('payments').where('userId', '==', uid).get();
  if (dryRun) return { found, paymentsKept: payments.size, erased: false };

  const failures: unknown[] = [];
  const writer = db.bulkWriter();
  const track = (operation: Promise<unknown>) => operation.catch((error) => failures.push(error));
  for (const [, refs] of targets) refs.forEach((ref) => track(writer.delete(ref)));
  const erasedAt = new Date().toISOString();
  const stripped = Object.fromEntries(PAYMENT_FIELDS_REMOVED.map((field) => [field, FieldValue.delete()]));
  payments.docs.forEach((doc) => track(writer.update(doc.ref, { ...stripped, accountErasedAt: erasedAt })));
  await writer.close();
  if (failures.length) throw new Error(`${failures.length} record(s) could not be erased. Run the erase again.`);

  // The profile and every collection under it, at any depth.
  await db.recursiveDelete(userRef);
  return { found, paymentsKept: payments.size, erased: true };
}
