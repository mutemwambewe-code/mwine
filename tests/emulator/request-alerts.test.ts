/** Request alerts against the Firestore emulator (`bun run test:emulator`), with stand-in senders. */
import { beforeEach, describe, expect, test } from 'bun:test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  REQUEST_ALERTS,
  alertNewRequest,
  readAlertSettings,
  saveAlertPhone,
  saveAlertSettings,
  sendHeldAlerts,
  sendTestAlert,
  type AlertDeps,
} from '@/lib/requests/alerts';
import { ALERT_TESTS_PER_DAY, type AlertItem } from '@/lib/requests/alert-plan';

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run with `bun run test:emulator`.');

const app = getApps()[0] ?? initializeApp({ projectId: 'demo-assetta' });
const db: Firestore = getFirestore(app);
const NOW = new Date('2026-11-08T10:00:00Z');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

type Sent = { channel: 'sms' | 'email'; to: string; text: string };
let sent: Sent[];
let failSends = false;
let counter = 0;
let uid: string;

function deps(contact: { phone?: string; email?: string } = { phone: '+260971234567', email: 'owner@example.com' }): AlertDeps {
  return {
    db,
    contact: async () => contact,
    sendSms: async (to, text) => {
      sent.push({ channel: 'sms', to, text });
      return !failSends;
    },
    sendEmail: async ({ to, subject, html }) => {
      sent.push({ channel: 'email', to, text: `${subject}\n${html}` });
      if (failSends) throw new Error('provider down');
      return true;
    },
    appUrl: 'https://assetta.site',
  };
}

const report: AlertItem = {
  type: 'report', propertyName: 'Lilac Court', unit: 'Flat 2', kind: 'maintenance', category: 'Plumbing', urgency: 'normal',
  reporterName: 'Mutale', verified: false, description: 'Tap leaking', reference: 'AST-AAAAA',
};

beforeEach(() => {
  sent = [];
  failSends = false;
  uid = `alertOwner${++counter}`;
});

describe('alertNewRequest', () => {
  test('two requests arriving together start one alert; the other is held', async () => {
    await Promise.all([alertNewRequest(deps(), uid, report, NOW), alertNewRequest(deps(), uid, { ...report, reference: 'AST-BBBBB' }, NOW)]);
    expect(sent.filter((s) => s.channel === 'sms')).toHaveLength(1);
    expect(sent.filter((s) => s.channel === 'email')).toHaveLength(1);
    expect((await db.collection(REQUEST_ALERTS).doc(uid).get()).data()).toMatchObject({ held: 1, smsSent: 1, emailsSent: 1 });
  });

  test('alerts go to the contact given for the owner, and an emergency skips the quiet period', async () => {
    await alertNewRequest(deps(), uid, report, NOW);
    await alertNewRequest(deps(), uid, { ...report, urgency: 'emergency' }, later(2));
    expect(sent.map((s) => `${s.channel}:${s.to}`)).toEqual([
      'sms:+260971234567',
      'email:owner@example.com',
      'sms:+260971234567',
      'email:owner@example.com',
    ]);
    expect(sent[2].text).toContain('EMERGENCY');
  });

  test('a failed send never throws, and the state is still saved', async () => {
    failSends = true;
    await alertNewRequest(deps(), uid, report, NOW);
    expect(sent).toHaveLength(2);
    expect((await db.collection(REQUEST_ALERTS).doc(uid).get()).data()?.lastAlertAt).toBe(NOW.toISOString());
  });

  test('switched off, nothing is sent', async () => {
    await saveAlertSettings(deps(), uid, { sms: false, email: false }, NOW);
    await alertNewRequest(deps(), uid, { ...report, urgency: 'emergency' }, NOW);
    expect(sent).toEqual([]);
  });
});

describe('sendHeldAlerts', () => {
  test('sends one morning summary for held requests, then nothing more', async () => {
    await alertNewRequest(deps(), uid, report, NOW);
    await alertNewRequest(deps(), uid, report, later(5));
    await alertNewRequest(deps(), uid, report, later(6));
    sent = [];
    const morning = new Date('2026-11-09T07:00:00Z');
    await sendHeldAlerts(deps(), { now: morning });
    const mine = sent.filter((s) => s.text.includes('2 new requests'));
    expect(mine.map((s) => s.channel).sort()).toEqual(['email', 'sms']);
    expect((await db.collection(REQUEST_ALERTS).doc(uid).get()).data()?.held).toBe(0);
    sent = [];
    await sendHeldAlerts(deps(), { now: morning });
    expect(sent.filter((s) => s.text.includes('2 new requests'))).toEqual([]);
  });

  test('stops starting summaries at its deadline', async () => {
    await db.collection(REQUEST_ALERTS).doc(uid).set({ held: 4, day: '2026-11-08' });
    await sendHeldAlerts(deps(), { now: NOW, deadline: Date.now() - 1 });
    expect(sent).toEqual([]);
    expect((await db.collection(REQUEST_ALERTS).doc(uid).get()).data()?.held).toBe(4);
  });
});

describe('settings', () => {
  test('the alert number is checked and cleaned, and can be cleared', async () => {
    expect(await saveAlertPhone(deps(), uid, 'not a number', NOW)).toBe(false);
    expect(await saveAlertPhone(deps(), uid, '0977 111 222', NOW)).toBe(true);
    expect((await db.collection(REQUEST_ALERTS).doc(uid).get()).data()?.phone).toBe('+260977111222');
    expect(await saveAlertPhone(deps(), uid, '', NOW)).toBe(true);
    expect((await db.collection(REQUEST_ALERTS).doc(uid).get()).data()?.phone).toBeNull();
  });

  test('settings read back with where alerts go', async () => {
    await saveAlertSettings(deps(), uid, { sms: false, email: true }, NOW);
    expect(await readAlertSettings(deps(), uid, NOW)).toEqual({ sms: false, email: true, phone: '+260971234567', emailAddress: 'owner@example.com' });
  });

  test('test messages are limited each day, and need an address', async () => {
    for (let i = 0; i < ALERT_TESTS_PER_DAY; i++) expect(await sendTestAlert(deps(), uid, 'sms', NOW)).toBe('sent');
    expect(await sendTestAlert(deps(), uid, 'sms', NOW)).toBe('too-many');
    expect(await sendTestAlert(deps(), uid, 'email', NOW)).toBe('sent');
    expect(await sendTestAlert(deps({}), uid, 'email', NOW)).toBe('no-address');
  });
});
