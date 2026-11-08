/** Saving applications from Apply codes, against the Firestore emulator (`bun run test:emulator`). */
import { beforeAll, describe, expect, test } from 'bun:test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { APPLY_LIMITS, submitApplication } from '@/lib/qr/applications';
import { issueQrCode, listQrCodes } from '@/lib/qr/codes';
import { parseApplication, type ApplicationInput } from '@/lib/qr/forms';
import { resolveQrCode, type ResolvedQrCode } from '@/lib/qr/resolve';
import { isReference } from '@/lib/qr/shared';

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run with `bun run test:emulator`.');

const app = getApps()[0] ?? initializeApp({ projectId: 'demo-assetta' });
const db: Firestore = getFirestore(app);
const OWNER = 'applyOwner';
const DAY_MS = 86_400_000;
const NOW = new Date('2026-11-08T10:00:00Z');
let code: ResolvedQrCode;
let keyCounter = 0;

function input(change: Record<string, unknown> = {}): ApplicationInput {
  const result = parseApplication(
    {
      token: code.token,
      idempotencyKey: `idem_key_${String(++keyCounter).padStart(8, '0')}`,
      name: 'Chanda Mwila',
      country: 'ZM',
      phone: `0971${String(100000 + keyCounter).slice(-6)}`,
      moveInDate: '2026-12-01',
      occupants: 2,
      consent: true,
      adult: true,
      ...change,
    },
    NOW
  );
  if (!result.ok) throw new Error(JSON.stringify(result.fields));
  return result.value;
}

const applications = () => db.collection('users').doc(OWNER).collection('tenant_applications');

beforeAll(async () => {
  await db.collection('users').doc(OWNER).set({ name: 'Owner A', subscription_status: 'ACTIVE', current_period_end: new Date(Date.now() + 90 * DAY_MS).toISOString() });
  await db.collection('billing_profiles').doc(OWNER).set({ tier: 'portfolio' });
  await db.collection('users').doc(OWNER).collection('properties').doc('flats').set({ name: 'Sunrise Flats', location: 'Kabulonga', type: 'Apartment', units: 4 });
  await issueQrCode(db, OWNER, 'flats', 'apply', { replace: false });
  const { token } = (await listQrCodes(db, OWNER, 'flats')).codes.apply!;
  code = (await resolveQrCode(token, db))!;
  expect(code.view).toMatchObject({ type: 'apply', controllerName: 'Owner A', waitingList: false });
});

describe('submitApplication', () => {
  test('saves the application to the code owner, for that property, with a reference', async () => {
    const outcome = await submitApplication(db, code, input({ email: 'chanda@example.com', message: 'Hello' }), '203.0.113.1', NOW);
    expect(outcome.status).toBe('created');
    if (outcome.status === 'rate-limited') return;
    expect(isReference(outcome.reference)).toBe(true);

    const saved = (await applications().where('reference', '==', outcome.reference).get()).docs[0].data();
    expect(saved).toMatchObject({
      source: 'qr',
      propertyId: 'flats',
      propertyName: 'Sunrise Flats',
      qrToken: code.token,
      name: 'Chanda Mwila',
      email: 'chanda@example.com',
      moveInDate: '2026-12-01',
      occupants: 2,
      message: 'Hello',
      status: 'new',
      waitingList: false,
      adultConfirmed: true,
    });
    expect(saved.phone).toMatch(/^\+260971\d{6}$/);
    expect(Math.round((saved.expireAt.toDate().getTime() - NOW.getTime()) / DAY_MS)).toBe(548);
  });

  test('a retry with the same key returns the same reference and saves nothing new', async () => {
    const once = input();
    const first = await submitApplication(db, code, once, '203.0.113.2', NOW);
    const before = (await applications().get()).size;
    const again = await submitApplication(db, code, once, '203.0.113.2', NOW);
    expect(again).toEqual({ status: 'duplicate', reference: (first as { reference: string }).reference });
    expect((await applications().get()).size).toBe(before);
  });

  test('the same phone within a day is counted on the first application, not saved again', async () => {
    const first = await submitApplication(db, code, input({ phone: '0977000001' }), '203.0.113.3', NOW);
    const before = (await applications().get()).size;
    const later = new Date(NOW.getTime() + 3 * 3600_000);
    const repeat = await submitApplication(db, code, input({ phone: '+260 977 000 001', name: 'Someone' }), '203.0.113.3', later);
    expect(repeat).toEqual({ status: 'repeat', reference: (first as { reference: string }).reference });
    expect((await applications().get()).size).toBe(before);
    const saved = (await applications().where('reference', '==', (first as { reference: string }).reference).get()).docs[0].data();
    expect(saved.repeats).toBe(1);
    expect(saved.name).toBe('Chanda Mwila');

    const nextDay = await submitApplication(db, code, input({ phone: '0977000001' }), '203.0.113.3', new Date(NOW.getTime() + 2 * DAY_MS));
    expect(nextDay.status).toBe('created');
  });

  test(`one address can send ${APPLY_LIMITS.perIpHour} an hour`, async () => {
    const ip = '198.51.100.50';
    for (let i = 0; i < APPLY_LIMITS.perIpHour; i++) expect((await submitApplication(db, code, input(), ip, NOW)).status).toBe('created');
    const before = (await applications().get()).size;
    expect((await submitApplication(db, code, input(), ip, NOW)).status).toBe('rate-limited');
    expect((await applications().get()).size).toBe(before);
    expect((await submitApplication(db, code, input(), '198.51.100.51', NOW)).status).toBe('created');
    expect((await submitApplication(db, code, input(), ip, new Date(NOW.getTime() + 3600_000))).status).toBe('created');
  });

  test('rate-limit records hold no address or token as it is', async () => {
    const ids = (await db.collection('rate_limits').get()).docs.map((doc) => `${doc.id} ${JSON.stringify(doc.data())}`).join('\n');
    expect(ids).not.toContain('198.51.100');
    expect(ids).not.toContain(code.token);
  });

  test(`a code takes at most ${APPLY_LIMITS.perCodeDay} a day`, async () => {
    const day = new Date('2026-11-20T08:00:00Z');
    for (let i = 0; i < APPLY_LIMITS.perCodeDay; i++) {
      const outcome = await submitApplication(db, code, input({ moveInDate: '2026-12-15' }), null, day);
      expect(outcome.status).toBe('created');
    }
    expect((await submitApplication(db, code, input({ moveInDate: '2026-12-15' }), null, day)).status).toBe('rate-limited');
  });
});
