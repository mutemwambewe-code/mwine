/**
 * The QR code service against the Firestore emulator. Run with
 * `bun run test:emulator`, which starts the emulator for the demo-assetta
 * project and points FIRESTORE_EMULATOR_HOST at it.
 */
import { beforeAll, describe, expect, test } from 'bun:test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  QR_CHANGES_PER_DAY,
  SCANS_COUNTED_PER_HOUR,
  QrCodeError,
  isPropertyId,
  issueQrCode,
  listQrCodes,
  recordQrScan,
  turnOffPropertyQrCodes,
  turnOffQrCode,
} from '@/lib/qr/codes';
import { resolveQrCode } from '@/lib/qr/resolve';
import { QR_CODES, QR_SLOTS } from '@/lib/qr/collections';
import { isPublicToken } from '@/lib/qr/shared';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error('These tests need the Firestore emulator: run `bun run test:emulator`.');
}

const app = getApps()[0] ?? initializeApp({ projectId: 'demo-assetta' });
const db: Firestore = getFirestore(app);

const DAY_MS = 24 * 60 * 60 * 1000;
const later = new Date(Date.now() + 90 * DAY_MS).toISOString();

const PORTFOLIO = 'portfolioOwner';
const PRO = 'proOwner';
const TRIAL = 'trialOwner';
const OTHER = 'otherOwner';

async function account(uid: string, profile: Record<string, unknown>, tier: string | null) {
  await db.collection('users').doc(uid).set({ email: `${uid}@example.com`, ...profile });
  if (tier) await db.collection('billing_profiles').doc(uid).set({ tier });
}

async function property(uid: string, id: string, name = 'Sunrise Flats') {
  await db
    .collection('users')
    .doc(uid)
    .collection('properties')
    .doc(id)
    .set({ name, location: 'Kabulonga', type: 'Apartment', units: 2, unitList: [{ id: 'u1', label: 'Flat 1' }, { id: 'u2', label: 'Flat 2' }] });
}

const code = async (token: string) => (await db.collection(QR_CODES).doc(token).get()).data();
const slot = async (uid: string, propertyId: string, type: string) => db.collection(QR_SLOTS).doc(`${uid}:${propertyId}:${type}`).get();

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof QrCodeError) return error.reason;
    throw error;
  }
  return 'no error';
}

beforeAll(async () => {
  await account(PORTFOLIO, { subscription_status: 'ACTIVE', current_period_end: later }, 'portfolio');
  await account(PRO, { subscription_status: 'ACTIVE', current_period_end: later }, 'pro');
  await account(TRIAL, { subscription_status: 'TRIAL', trial_end_date: later }, null);
  await account(OTHER, { subscription_status: 'ACTIVE', current_period_end: later }, 'portfolio');
  for (const id of ['create', 'race', 'replace', 'off', 'cap', 'delete', 'scan', 'shared']) await property(PORTFOLIO, id);
  await property(PRO, 'pro1');
  await property(TRIAL, 'trial1');
  // Same property ID in another account: its slots must not meet the first account's.
  await property(OTHER, 'shared');
});

describe('creating codes', () => {
  test('a Portfolio account creates a code, and creating again keeps it', async () => {
    const before = await listQrCodes(db, PORTFOLIO, 'create');
    expect(before).toEqual({ canIssue: true, codes: { apply: null, report: null } });

    await issueQrCode(db, PORTFOLIO, 'create', 'apply', { replace: false });
    const first = (await listQrCodes(db, PORTFOLIO, 'create')).codes.apply!;
    expect(isPublicToken(first.token)).toBe(true);
    expect(first.url).toBe(`https://assetta.site/q/${first.token}`);
    expect(first.scanCount).toBe(0);
    expect(await code(first.token)).toMatchObject({ ownerUid: PORTFOLIO, propertyId: 'create', type: 'apply', status: 'active', scanCount: 0 });

    await issueQrCode(db, PORTFOLIO, 'create', 'apply', { replace: false });
    const again = await listQrCodes(db, PORTFOLIO, 'create');
    expect(again.codes.apply!.token).toBe(first.token);
    expect(again.codes.report).toBeNull();
  });

  test('the code opens the Apply page for that property', async () => {
    const { token } = (await listQrCodes(db, PORTFOLIO, 'create')).codes.apply!;
    const resolved = await resolveQrCode(token, db);
    expect(resolved?.view.type).toBe('apply');
    expect(resolved?.view.property.name).toBe('Sunrise Flats');
  });

  test('five creates at once leave exactly one live code', async () => {
    await Promise.all(Array.from({ length: 5 }, () => issueQrCode(db, PORTFOLIO, 'race', 'report', { replace: false })));
    const live = await db.collection(QR_CODES).where('ownerUid', '==', PORTFOLIO).where('propertyId', '==', 'race').where('status', '==', 'active').get();
    expect(live.size).toBe(1);
    expect((await listQrCodes(db, PORTFOLIO, 'race')).codes.report!.token).toBe(live.docs[0].id);
  });

  test('a current free trial can create codes', async () => {
    await issueQrCode(db, TRIAL, 'trial1', 'report', { replace: false });
    expect((await listQrCodes(db, TRIAL, 'trial1')).codes.report).not.toBeNull();
  });

  test('a Pro account cannot create codes', async () => {
    expect(await failure(issueQrCode(db, PRO, 'pro1', 'apply', { replace: false }))).toBe('no-access');
    expect((await listQrCodes(db, PRO, 'pro1')).canIssue).toBe(false);
  });

  test('a property that is not in the account is not found', async () => {
    expect(await failure(issueQrCode(db, PORTFOLIO, 'missing', 'apply', { replace: false }))).toBe('not-found');
    expect(await failure(listQrCodes(db, PORTFOLIO, 'missing'))).toBe('not-found');
    expect(await failure(listQrCodes(db, PRO, 'create'))).toBe('not-found');
  });
});

describe('replacing and turning off', () => {
  test('replacing turns the old code off at once and issues a new one', async () => {
    await issueQrCode(db, PORTFOLIO, 'replace', 'report', { replace: false });
    const old = (await listQrCodes(db, PORTFOLIO, 'replace')).codes.report!.token;

    const now = new Date();
    await issueQrCode(db, PORTFOLIO, 'replace', 'report', { replace: true }, now);
    const fresh = (await listQrCodes(db, PORTFOLIO, 'replace')).codes.report!.token;
    expect(fresh).not.toBe(old);

    const oldCode = await code(old);
    expect(oldCode?.status).toBe('revoked');
    expect(oldCode?.revokedAt).toBe(now.toISOString());
    const expires = oldCode?.expireAt.toDate().getTime();
    expect(Math.round((expires - now.getTime()) / DAY_MS)).toBe(400);

    expect(await resolveQrCode(old, db)).toBeNull();
    expect((await resolveQrCode(fresh, db))?.view.type).toBe('report');
  });

  test('turning off stops the code, and a new one can be created later', async () => {
    await issueQrCode(db, PORTFOLIO, 'off', 'apply', { replace: false });
    const token = (await listQrCodes(db, PORTFOLIO, 'off')).codes.apply!.token;

    await turnOffQrCode(db, PORTFOLIO, 'off', 'apply');
    expect((await listQrCodes(db, PORTFOLIO, 'off')).codes.apply).toBeNull();
    expect((await code(token))?.status).toBe('revoked');
    expect(await resolveQrCode(token, db)).toBeNull();

    await issueQrCode(db, PORTFOLIO, 'off', 'apply', { replace: false });
    const next = (await listQrCodes(db, PORTFOLIO, 'off')).codes.apply!.token;
    expect(next).not.toBe(token);
    expect(await resolveQrCode(token, db)).toBeNull();
  });

  test('a lapsed account can still see and turn off its codes', async () => {
    const token = 'ProAccountOldCode00000';
    await db.collection(QR_CODES).doc(token).set({ token, ownerUid: PRO, propertyId: 'pro1', type: 'report', status: 'active', createdAt: '2026-01-01T00:00:00.000Z', revokedAt: null, scanCount: 4 });
    await db.collection(QR_SLOTS).doc(`${PRO}:pro1:report`).set({ ownerUid: PRO, propertyId: 'pro1', type: 'report', token });

    const view = await listQrCodes(db, PRO, 'pro1');
    expect(view.canIssue).toBe(false);
    expect(view.codes.report?.scanCount).toBe(4);
    expect(await failure(issueQrCode(db, PRO, 'pro1', 'report', { replace: true }))).toBe('no-access');

    await turnOffQrCode(db, PRO, 'pro1', 'report');
    expect((await code(token))?.status).toBe('revoked');
  });

  test('another account cannot see or turn off these codes, even with the same property ID', async () => {
    await issueQrCode(db, PORTFOLIO, 'shared', 'apply', { replace: false });
    const token = (await listQrCodes(db, PORTFOLIO, 'shared')).codes.apply!.token;

    expect((await listQrCodes(db, OTHER, 'shared')).codes.apply).toBeNull();
    await turnOffQrCode(db, OTHER, 'shared', 'apply');
    await turnOffPropertyQrCodes(db, OTHER, 'shared');
    expect((await code(token))?.status).toBe('active');
    expect((await listQrCodes(db, PORTFOLIO, 'shared')).codes.apply?.token).toBe(token);
  });

  test(`a property gets at most ${QR_CHANGES_PER_DAY} new codes of a type a day`, async () => {
    const today = new Date('2026-11-07T10:00:00Z');
    for (let i = 0; i < QR_CHANGES_PER_DAY; i++) await issueQrCode(db, PORTFOLIO, 'cap', 'apply', { replace: true }, today);
    const last = (await listQrCodes(db, PORTFOLIO, 'cap')).codes.apply!.token;

    expect(await failure(issueQrCode(db, PORTFOLIO, 'cap', 'apply', { replace: true }, today))).toBe('too-many-changes');
    expect((await listQrCodes(db, PORTFOLIO, 'cap')).codes.apply!.token).toBe(last);

    const tomorrow = new Date('2026-11-08T10:00:00Z');
    await issueQrCode(db, PORTFOLIO, 'cap', 'apply', { replace: true }, tomorrow);
    expect((await listQrCodes(db, PORTFOLIO, 'cap')).codes.apply!.token).not.toBe(last);
  });

  test('deleting a property turns off both its codes and clears their slots', async () => {
    await issueQrCode(db, PORTFOLIO, 'delete', 'apply', { replace: false });
    await issueQrCode(db, PORTFOLIO, 'delete', 'report', { replace: false });
    const { apply, report } = (await listQrCodes(db, PORTFOLIO, 'delete')).codes;

    await db.collection('users').doc(PORTFOLIO).collection('properties').doc('delete').delete();
    await turnOffPropertyQrCodes(db, PORTFOLIO, 'delete');

    expect((await code(apply!.token))?.status).toBe('revoked');
    expect((await code(report!.token))?.status).toBe('revoked');
    expect((await slot(PORTFOLIO, 'delete', 'apply')).exists).toBe(false);
    expect((await slot(PORTFOLIO, 'delete', 'report')).exists).toBe(false);
  });
});

describe('scan counting', () => {
  test('counts scans of a live code, with no visitor data', async () => {
    await issueQrCode(db, PORTFOLIO, 'scan', 'report', { replace: false });
    const { token } = (await listQrCodes(db, PORTFOLIO, 'scan')).codes.report!;

    const now = new Date('2026-11-07T10:15:00Z');
    expect(await recordQrScan(db, token, now)).toBe(true);
    expect(await recordQrScan(db, token, now)).toBe(true);

    const view = (await listQrCodes(db, PORTFOLIO, 'scan')).codes.report!;
    expect(view.scanCount).toBe(2);
    expect(view.lastScannedAt).toBe(now.toISOString());
    const stored = await code(token);
    expect(Object.keys(stored!).sort()).toEqual(
      ['createdAt', 'lastScannedAt', 'ownerUid', 'propertyId', 'revokedAt', 'scanCount', 'scanHour', 'scanHourCount', 'status', 'token', 'type'].sort()
    );
  });

  test(`stops counting after ${SCANS_COUNTED_PER_HOUR} an hour, and starts again the next hour`, async () => {
    const { token } = (await listQrCodes(db, PORTFOLIO, 'scan')).codes.report!;
    await db.collection(QR_CODES).doc(token).update({ scanHour: '2026-11-07T11', scanHourCount: SCANS_COUNTED_PER_HOUR });

    expect(await recordQrScan(db, token, new Date('2026-11-07T11:59:00Z'))).toBe(false);
    expect(await recordQrScan(db, token, new Date('2026-11-07T12:00:00Z'))).toBe(true);
    expect((await code(token))?.scanHourCount).toBe(1);
  });

  test('ignores turned-off, unknown and malformed codes', async () => {
    const { token } = (await listQrCodes(db, PORTFOLIO, 'scan')).codes.report!;
    await turnOffQrCode(db, PORTFOLIO, 'scan', 'report');
    const before = (await code(token))?.scanCount;

    expect(await recordQrScan(db, token)).toBe(false);
    expect((await code(token))?.scanCount).toBe(before);
    expect(await recordQrScan(db, 'NoSuchCode000000000000')).toBe(false);
    expect(await recordQrScan(db, '../users/portfolioOwner')).toBe(false);
    expect(await recordQrScan(db, 42)).toBe(false);
  });
});

test('property IDs that could become paths are refused', () => {
  expect(isPropertyId('Ab12_cd-34')).toBe(true);
  for (const bad of ['', '../x', 'a/b', 'a b', 'x'.repeat(129), 42, null]) expect(isPropertyId(bad)).toBe(false);
});
