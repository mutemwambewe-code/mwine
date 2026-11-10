/**
 * Server-only. Sends a landlord alerts about new requests from their own QR
 * codes, by SMS and email, to the phone and verified email on their account.
 *
 * The request is always saved before this runs, and nothing here throws: a
 * failed alert never loses a request, which still shows in Requests. The
 * decision is made in a transaction on request_alerts/{uid}, so two requests
 * arriving together cannot both start an alert or pass the daily caps. Sending
 * happens after the transaction. Alerts never count against the landlord's SMS
 * or email allowance.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { appUrl } from '@/lib/email/layout';
import { phoneKey } from '@/lib/phone';
import { sendEmail } from '@/lib/resend';
import { sendSmsMessage } from '@/lib/sms';
import {
  ALERT_TESTS_PER_DAY,
  alertEmailHtml,
  alertSms,
  alertSubject,
  normaliseAlertState,
  planAlert,
  planSummary,
  summaryEmailHtml,
  summarySms,
  testEmailHtml,
  type AlertItem,
  type AlertPlan,
  type AlertSettings,
  type AlertState,
  type Contact,
} from '@/lib/requests/alert-plan';

export const REQUEST_ALERTS = 'request_alerts';

export type AlertDeps = {
  db: Firestore;
  contact: (uid: string) => Promise<Contact>;
  sendSms: (to: string, text: string) => Promise<boolean>;
  sendEmail: (message: { to: string; subject: string; html: string }) => Promise<boolean>;
  /** The site address for links, such as https://assetta.site. */
  appUrl: string;
};

/**
 * The landlord's own contact details: the email only if verified, and the alert
 * number they set in Settings, or else the phone on their profile.
 */
export async function ownerContact(db: Firestore, uid: string): Promise<Contact> {
  const [alerts, profile, account] = await Promise.all([
    db.collection(REQUEST_ALERTS).doc(uid).get().then((snapshot) => snapshot.data() ?? {}),
    db.collection('users').doc(uid).get().then((snapshot) => snapshot.data() ?? {}),
    getAdminAuth()
      .getUser(uid)
      .catch(() => null),
  ]);
  const phone = phoneKey(alerts.phone) || phoneKey(profile.phone);
  const email = account?.emailVerified && account.email ? account.email : undefined;
  return { ...(phone ? { phone } : {}), ...(email ? { email } : {}) };
}

export function defaultAlertDeps(db: Firestore = getAdminDb()): AlertDeps {
  return {
    db,
    contact: (uid) => ownerContact(db, uid),
    sendSms: async (to, text) => (await sendSmsMessage(to, text)).success,
    sendEmail: async ({ to, subject, html }) => (await sendEmail({ to: [to], subject, html })).success,
    appUrl: appUrl(),
  };
}

const hostOf = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

/** Runs `plan` against the saved state in a transaction and saves what it returns. */
async function decide(
  deps: AlertDeps,
  uid: string,
  now: Date,
  plan: (state: AlertState, contact: Contact) => AlertPlan
): Promise<{ plan: AlertPlan; contact: Contact }> {
  const contact = await deps.contact(uid);
  const ref = deps.db.collection(REQUEST_ALERTS).doc(uid);
  const decided = await deps.db.runTransaction(async (tx) => {
    const state = normaliseAlertState((await tx.get(ref)).data(), now);
    const result = plan(state, contact);
    tx.set(ref, result.next);
    return result;
  });
  return { plan: decided, contact };
}

async function deliver(deps: AlertDeps, uid: string, contact: Contact, plan: AlertPlan, sms: string, email: { subject: string; html: string }) {
  const sends: Promise<boolean>[] = [];
  if (plan.sms && contact.phone) sends.push(deps.sendSms(contact.phone, sms));
  if (plan.email && contact.email) sends.push(deps.sendEmail({ to: contact.email, ...email }));
  const results = await Promise.allSettled(sends);
  const failed = results.filter((r) => r.status === 'rejected' || r.value === false).length;
  // Never the account, phone or address: just that something did not go.
  if (failed) console.error(`[Alerts] ${failed} alert(s) not delivered`);
}

/** Tells the landlord about one new request, now or later. Never throws. */
export async function alertNewRequest(deps: AlertDeps, uid: string, item: AlertItem, now = new Date()): Promise<void> {
  try {
    const { plan, contact } = await decide(deps, uid, now, (state, c) => planAlert(state, c, item, now));
    if (!plan.sms && !plan.email) return;
    await deliver(deps, uid, contact, plan, alertSms(item, plan.alsoWaiting, hostOf(deps.appUrl)), {
      subject: alertSubject(item),
      html: alertEmailHtml(item, plan.alsoWaiting, deps.appUrl),
    });
  } catch (error) {
    console.error('[Alerts] Alert failed:', (error as { code?: unknown })?.code ?? 'unknown');
  }
}

/**
 * The morning summary: one message to each landlord with requests still held
 * from a quiet period or a reached cap. Run by the daily cron.
 */
export async function sendHeldAlerts(
  deps: AlertDeps,
  { now = new Date(), limit = 200, deadline = Infinity }: { now?: Date; limit?: number; deadline?: number } = {}
): Promise<{ accounts: number; sent: number }> {
  const waiting = await deps.db.collection(REQUEST_ALERTS).where('held', '>', 0).limit(limit).get();
  let sent = 0;
  for (const doc of waiting.docs) {
    // The rest wait for the catch-up run; their requests are already in Requests.
    if (Date.now() > deadline) break;
    try {
      const { plan, contact } = await decide(deps, doc.id, now, (state, c) => planSummary(state, c, now));
      if (!plan.sms && !plan.email) continue;
      await deliver(deps, doc.id, contact, plan, summarySms(plan.alsoWaiting, hostOf(deps.appUrl)), {
        subject: `${plan.alsoWaiting} new request${plan.alsoWaiting === 1 ? '' : 's'} waiting in Assetta`,
        html: summaryEmailHtml(plan.alsoWaiting, deps.appUrl),
      });
      sent++;
    } catch (error) {
      console.error('[Alerts] Summary failed:', (error as { code?: unknown })?.code ?? 'unknown');
    }
  }
  return { accounts: waiting.size, sent };
}

export type AlertSettingsView = AlertSettings & { phone: string | null; emailAddress: string | null };

export async function readAlertSettings(deps: AlertDeps, uid: string, now = new Date()): Promise<AlertSettingsView> {
  const [snapshot, contact] = await Promise.all([deps.db.collection(REQUEST_ALERTS).doc(uid).get(), deps.contact(uid)]);
  const state = normaliseAlertState(snapshot.data(), now);
  return { sms: state.sms, email: state.email, phone: contact.phone ?? null, emailAddress: contact.email ?? null };
}

export async function saveAlertSettings(deps: AlertDeps, uid: string, settings: AlertSettings, now = new Date()): Promise<void> {
  const ref = deps.db.collection(REQUEST_ALERTS).doc(uid);
  await deps.db.runTransaction(async (tx) => {
    const state = normaliseAlertState((await tx.get(ref)).data(), now);
    // Switching both off also forgets anything held, so no summary arrives later.
    const held = settings.sms || settings.email ? state.held : 0;
    tx.set(ref, { ...state, ...settings, held });
  });
}

/** Sets the number alert texts go to. An empty value clears it. Returns false for a number that is not valid. */
export async function saveAlertPhone(deps: AlertDeps, uid: string, typed: string, now = new Date()): Promise<boolean> {
  const phone = typed.trim() === '' ? null : phoneKey(typed);
  if (phone === '') return false;
  const ref = deps.db.collection(REQUEST_ALERTS).doc(uid);
  await deps.db.runTransaction(async (tx) => {
    const state = normaliseAlertState((await tx.get(ref)).data(), now);
    tx.set(ref, { ...state, phone });
  });
  return true;
}

export type TestOutcome = 'sent' | 'no-address' | 'too-many' | 'failed';

/** A test message on one channel, so the landlord can check the number or address. A few a day. */
export async function sendTestAlert(deps: AlertDeps, uid: string, channel: 'sms' | 'email', now = new Date()): Promise<TestOutcome> {
  const contact = await deps.contact(uid);
  const to = channel === 'sms' ? contact.phone : contact.email;
  if (!to) return 'no-address';

  const ref = deps.db.collection(REQUEST_ALERTS).doc(uid);
  const field = channel === 'sms' ? 'smsTests' : 'emailTests';
  const allowed = await deps.db.runTransaction(async (tx) => {
    const state = normaliseAlertState((await tx.get(ref)).data(), now);
    if (state[field] >= ALERT_TESTS_PER_DAY) return false;
    tx.set(ref, { ...state, [field]: state[field] + 1 });
    return true;
  });
  if (!allowed) return 'too-many';

  const host = hostOf(deps.appUrl);
  const ok =
    channel === 'sms'
      ? await deps.sendSms(to, `Assetta: this is a test. Request alerts will come to this number. See ${host}/requests`)
      : await deps.sendEmail({
          to,
          subject: 'Test: Assetta request alerts',
          html: testEmailHtml(deps.appUrl),
        });
  return ok ? 'sent' : 'failed';
}
