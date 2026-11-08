/** Saving reports from Report codes, and the tracking page, against the Firestore emulator (`bun run test:emulator`). */
import { beforeAll, describe, expect, test } from 'bun:test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { issueQrCode, listQrCodes } from '@/lib/qr/codes';
import { parseReport, reportUnit, type ReportInput } from '@/lib/qr/forms';
import { PUBLIC_IP_LIMITS } from '@/lib/qr/rate-limits';
import { REPORT_LIMITS, submitReport, type ReportOutcome } from '@/lib/qr/reports';
import { resolveQrCode, resolveTrackingToken, type ResolvedQrCode } from '@/lib/qr/resolve';
import { UNIT_ELSEWHERE, isPublicToken, isReference } from '@/lib/qr/shared';

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run with `bun run test:emulator`.');

const app = getApps()[0] ?? initializeApp({ projectId: 'demo-assetta' });
const db: Firestore = getFirestore(app);
const OWNER = 'reportOwner';
const DAY_MS = 86_400_000;
const NOW = new Date('2026-11-08T10:00:00Z');
let code: ResolvedQrCode;
let keyCounter = 0;
let ipCounter = 0;

const owner = () => db.collection('users').doc(OWNER);
const tickets = () => owner().collection('maintenance_tickets');

/** A fresh address per call, so the shared per-address limits only bite where a test means them to. */
const freshIp = () => `192.0.2.${++ipCounter}`;

function input(change: Record<string, unknown> = {}): ReportInput {
  const result = parseReport({
    token: code.token,
    idempotencyKey: `report_key_${String(++keyCounter).padStart(8, '0')}`,
    kind: 'maintenance',
    category: 'Plumbing',
    urgency: 'normal',
    unitId: 'u1',
    description: 'Kitchen tap leaking.',
    name: 'Mutale Banda',
    country: 'ZM',
    phone: `0966${String(100000 + keyCounter).slice(-6)}`,
    consent: true,
    adult: true,
    ...change,
  });
  if (!result.ok) throw new Error(JSON.stringify(result.fields));
  return result.value;
}

async function send(report: ReportInput, ip: string | null = freshIp(), now = NOW): Promise<ReportOutcome> {
  return submitReport(db, code, report, reportUnit(code.view.type === 'report' ? code.view.units : null, report)!, ip, now);
}

async function ticketFor(outcome: ReportOutcome) {
  if (outcome.status === 'rate-limited') throw new Error('rate limited');
  const found = await tickets().where('reference', '==', outcome.reference).get();
  expect(found.size).toBe(1);
  return { id: found.docs[0].id, ...found.docs[0].data() };
}

beforeAll(async () => {
  await owner().set({ name: 'Owner R', subscription_status: 'ACTIVE', current_period_end: new Date(Date.now() + 90 * DAY_MS).toISOString() });
  await db.collection('billing_profiles').doc(OWNER).set({ tier: 'portfolio' });
  await owner().collection('properties').doc('court').set({
    name: 'Lilac Court',
    location: 'Rhodes Park',
    type: 'Residential Apartments',
    units: 2,
    unitList: [
      { id: 'u1', label: 'Flat 1' },
      { id: 'u2', label: 'Flat 2' },
    ],
  });
  await owner().collection('properties').doc('other').set({ name: 'Other Place', location: '', type: 'House', units: 1 });
  // A tenant here (by ID), an older tenant here (by name only), and one at another property.
  await owner().collection('tenants').doc('t-here').set({ name: 'Here', propertyId: 'court', property: 'Lilac Court', phone: '0977 111 222' });
  await owner().collection('tenants').doc('t-old').set({ name: 'Old', property: 'Lilac Court', phone: '260977333444' });
  await owner().collection('tenants').doc('t-other').set({ name: 'Other', propertyId: 'other', property: 'Other Place', phone: '+260977555666' });
  await owner().collection('tenants').doc('t-samename').set({ name: 'Elsewhere', propertyId: 'other', property: 'Lilac Court', phone: '+260977777888' });

  await issueQrCode(db, OWNER, 'court', 'report', { replace: false });
  const { token } = (await listQrCodes(db, OWNER, 'court')).codes.report!;
  code = (await resolveQrCode(token, db))!;
});

describe('the Report page', () => {
  test('shows the property, its units and the owner name, and no emergency number by default', () => {
    expect(code.view).toEqual({
      type: 'report',
      property: { name: 'Lilac Court', location: 'Rhodes Park', type: 'Residential Apartments' },
      units: [
        { id: 'u1', label: 'Flat 1' },
        { id: 'u2', label: 'Flat 2' },
      ],
      controllerName: 'Owner R',
      emergencyPhone: null,
    });
  });

  test('shows an emergency number only once the owner adds a valid one', async () => {
    const property = owner().collection('properties').doc('court');
    await property.update({ emergencyContact: 'call me' });
    expect((await resolveQrCode(code.token, db))?.view).toMatchObject({ emergencyPhone: null });
    await property.update({ emergencyContact: '0971 000 111' });
    expect((await resolveQrCode(code.token, db))?.view).toMatchObject({ emergencyPhone: '+260971000111' });
    await property.update({ emergencyContact: '' });
  });
});

describe('submitReport', () => {
  test('saves the report to the code owner, for that property, with a reference and tracking link', async () => {
    const outcome = await send(input({ urgency: 'high', description: 'Water coming through the ceiling.' }));
    expect(outcome.status).toBe('created');
    if (outcome.status === 'rate-limited') return;
    expect(isReference(outcome.reference)).toBe(true);
    expect(isPublicToken(outcome.trackingToken)).toBe(true);

    const saved = await ticketFor(outcome);
    expect(saved).toMatchObject({
      source: 'qr',
      propertyId: 'court',
      propertyName: 'Lilac Court',
      qrToken: code.token,
      trackingToken: outcome.trackingToken,
      kind: 'maintenance',
      category: 'Plumbing',
      urgency: 'high',
      unit: 'Flat 1',
      unitId: 'u1',
      description: 'Water coming through the ceiling.',
      reporterName: 'Mutale Banda',
      verified: false,
      status: 'open',
      cost: 0,
      photos: [],
      adultConfirmed: true,
    });
    expect(saved).not.toHaveProperty('tenantId');
    expect(saved).not.toHaveProperty('repeatOf');
  });

  test('a phone matching a tenant at this property marks the report verified, by property ID or by name', async () => {
    const byId = await ticketFor(await send(input({ phone: '+260 977 111 222' })));
    expect(byId).toMatchObject({ verified: true, tenantId: 't-here' });
    const byName = await ticketFor(await send(input({ phone: '0977333444' })));
    expect(byName).toMatchObject({ verified: true, tenantId: 't-old' });
  });

  test("a tenant of another property is not matched, even one carrying this property's name", async () => {
    for (const phone of ['0977555666', '0977777888']) {
      const saved = await ticketFor(await send(input({ phone })));
      expect(saved.verified).toBe(false);
      expect(saved).not.toHaveProperty('tenantId');
    }
  });

  test('matching and non-matching reporters get answers of the same shape', async () => {
    const matched = await send(input({ phone: '0977111222' }));
    const unmatched = await send(input({ phone: '0961999888' }));
    expect(Object.keys(matched).sort()).toEqual(Object.keys(unmatched).sort());
    expect(matched.status).toBe(unmatched.status);
  });

  test('somewhere else is saved with no unit', async () => {
    const saved = await ticketFor(await send(input({ unitId: UNIT_ELSEWHERE, kind: 'complaint', category: 'Security' })));
    expect(saved).toMatchObject({ unit: '', kind: 'complaint', category: 'Security' });
    expect(saved).not.toHaveProperty('unitId');
  });

  test('a retry with the same key returns the same reference and link, and saves nothing new', async () => {
    const once = input();
    const first = await send(once);
    const before = (await tickets().count().get()).data().count;
    const again = await send(once);
    expect(again).toEqual({ ...first, status: 'duplicate' } as ReportOutcome);
    expect((await tickets().count().get()).data().count).toBe(before);
  });

  test('a second report from the same phone within a day is its own ticket, marked as a repeat', async () => {
    const phone = '0955123123';
    const first = await send(input({ phone }));
    const second = await send(input({ phone, category: 'Electrical' }), freshIp(), new Date(NOW.getTime() + 60_000));
    if (first.status === 'rate-limited' || second.status === 'rate-limited') throw new Error('rate limited');
    expect(second.trackingToken).not.toBe(first.trackingToken);
    const firstTicket = await ticketFor(first);
    expect(await ticketFor(second)).toMatchObject({ repeatOf: firstTicket.id, category: 'Electrical' });

    const nextDay = await send(input({ phone }), freshIp(), new Date(NOW.getTime() + DAY_MS + 60_000));
    expect(await ticketFor(nextDay)).not.toHaveProperty('repeatOf');
  });

  test('one address is limited across forms each hour', async () => {
    const ip = '203.0.113.200';
    for (let i = 0; i < PUBLIC_IP_LIMITS.perHour; i++) expect((await send(input(), ip)).status).toBe('created');
    expect((await send(input(), ip)).status).toBe('rate-limited');
    expect((await send(input(), ip, new Date(NOW.getTime() + 3_600_000))).status).toBe('created');
  });

  test('a code takes a limited number of reports a day', async () => {
    const day = new Date('2026-11-20T08:00:00Z');
    for (let i = 0; i < REPORT_LIMITS.perCodeDay; i++) expect((await send(input(), null, day)).status).toBe('created');
    expect((await send(input(), null, day)).status).toBe('rate-limited');
  });
});

describe('tracking', () => {
  test('shows reference, category and status only, and follows status changes', async () => {
    const outcome = await send(input({ category: 'Water supply' }));
    if (outcome.status === 'rate-limited') throw new Error('rate limited');
    const view = await resolveTrackingToken(outcome.trackingToken, db, NOW);
    expect(view).toEqual({ reference: outcome.reference, category: 'Water supply', status: 'open', updatedAt: NOW.toISOString() });

    const ticket = await ticketFor(outcome);
    await tickets().doc(ticket.id).update({ status: 'in_progress', updatedAt: '2026-11-09T09:00:00.000Z' });
    expect(await resolveTrackingToken(outcome.trackingToken, db, NOW)).toMatchObject({ status: 'in_progress', updatedAt: '2026-11-09T09:00:00.000Z' });
  });

  test('a deleted report, an expired link or an unknown token shows nothing', async () => {
    const outcome = await send(input());
    if (outcome.status === 'rate-limited') throw new Error('rate limited');
    expect(await resolveTrackingToken(outcome.trackingToken, db, new Date(NOW.getTime() + 401 * DAY_MS))).toBeNull();
    await tickets().doc((await ticketFor(outcome)).id).delete();
    expect(await resolveTrackingToken(outcome.trackingToken, db, NOW)).toBeNull();
    expect(await resolveTrackingToken('AAAAAAAAAAAAAAAAAAAAAA', db, NOW)).toBeNull();
  });
});
