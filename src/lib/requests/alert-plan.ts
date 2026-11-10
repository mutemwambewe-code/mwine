/**
 * Alerts to a landlord about new requests from their own QR codes. Pure: the
 * decision of whether to alert now, and the wording, with no Firebase, so it is
 * unit-tested directly. src/lib/requests/alerts.ts does the reading, writing and
 * sending.
 *
 * Alerts go only to the landlord who owns the code, at the email and phone on
 * their own account, never to anything typed into a public form. They do not
 * count against the landlord's SMS or email allowance; the daily caps here keep
 * the cost bounded instead.
 */
import { escapeHtml } from '@/lib/html';
import { phoneKey } from '@/lib/phone';
import { emailParagraphs, renderEmail } from '@/lib/email/layout';
import type { TicketKind, TicketUrgency } from '@/lib/types';

/** After an alert, further non-emergency requests wait this long and go out together. */
export const ALERT_QUIET_MINUTES = 30;
/** Alert texts per landlord per Lusaka day, emergencies included. */
export const ALERT_SMS_PER_DAY = 10;
export const ALERT_EMAILS_PER_DAY = 40;
/** Test messages from Settings per landlord per day, per channel. */
export const ALERT_TESTS_PER_DAY = 3;

export type AlertSettings = { sms: boolean; email: boolean };
export const DEFAULT_ALERT_SETTINGS: AlertSettings = { sms: true, email: true };

/** request_alerts/{uid}: the landlord's choices and today's counts. Server-only. */
export type AlertState = AlertSettings & {
  /** The number alert texts go to, as +260…, set in Settings. Null falls back to the profile's phone. */
  phone: string | null;
  /** When the last alert went out (ISO). */
  lastAlertAt: string | null;
  /** Requests that arrived during a quiet period and have not been mentioned yet. */
  held: number;
  /** The Lusaka day the counts below belong to (YYYY-MM-DD). */
  day: string;
  smsSent: number;
  emailsSent: number;
  smsTests: number;
  emailTests: number;
};

export type ReportAlert = {
  type: 'report';
  propertyName: string;
  unit: string;
  kind: TicketKind;
  category: string;
  urgency: TicketUrgency;
  reporterName: string;
  verified: boolean;
  description: string;
  reference: string;
};

export type ApplicationAlert = {
  type: 'application';
  propertyName: string;
  name: string;
  waitingList: boolean;
  desiredUnit: string;
  moveInDate: string;
  occupants: number;
  reference: string;
};

export type AlertItem = ReportAlert | ApplicationAlert;

export type Contact = { email?: string; phone?: string };

export type AlertPlan = {
  /** The state to save, whether or not anything is sent. */
  next: AlertState;
  sms: boolean;
  email: boolean;
  /** Earlier held requests this alert also mentions. */
  alsoWaiting: number;
};

const MINUTE_MS = 60_000;

export function lusakaDay(now: Date): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });
}

/** A saved state, cleaned, with the daily counts reset on a new Lusaka day. */
export function normaliseAlertState(raw: unknown, now: Date): AlertState {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const day = lusakaDay(now);
  const count = (value: unknown) => (data.day === day && typeof value === 'number' && value >= 0 ? Math.floor(value) : 0);
  return {
    sms: typeof data.sms === 'boolean' ? data.sms : DEFAULT_ALERT_SETTINGS.sms,
    email: typeof data.email === 'boolean' ? data.email : DEFAULT_ALERT_SETTINGS.email,
    phone: phoneKey(data.phone) || null,
    lastAlertAt: typeof data.lastAlertAt === 'string' ? data.lastAlertAt : null,
    held: typeof data.held === 'number' && data.held > 0 ? Math.floor(data.held) : 0,
    day,
    smsSent: count(data.smsSent),
    emailsSent: count(data.emailsSent),
    smsTests: count(data.smsTests),
    emailTests: count(data.emailTests),
  };
}

export const isEmergency = (item: AlertItem) => item.type === 'report' && item.urgency === 'emergency';

/** Which channels can carry an alert now: switched on, an address on file, and under today's cap. */
function openChannels(state: AlertState, contact: Contact) {
  return {
    sms: state.sms && Boolean(contact.phone) && state.smsSent < ALERT_SMS_PER_DAY,
    email: state.email && Boolean(contact.email) && state.emailsSent < ALERT_EMAILS_PER_DAY,
  };
}

/**
 * Decides what to do about one new request. Emergencies go out at once. Other
 * requests go out at once unless an alert went out in the last quiet period;
 * then they are held and mentioned in the next alert, or in the morning summary.
 * When every channel is switched off nothing is held; when the caps are reached,
 * requests are held for the morning.
 */
export function planAlert(state: AlertState, contact: Contact, item: AlertItem, now: Date): AlertPlan {
  const hold = (): AlertPlan => ({
    next: { ...state, held: state.held + 1 },
    sms: false,
    email: false,
    alsoWaiting: 0,
  });
  if (!state.sms && !state.email) return { next: state, sms: false, email: false, alsoWaiting: 0 };

  const last = state.lastAlertAt ? Date.parse(state.lastAlertAt) : NaN;
  const quiet = !Number.isNaN(last) && now.getTime() - last < ALERT_QUIET_MINUTES * MINUTE_MS;
  if (quiet && !isEmergency(item)) return hold();

  const channels = openChannels(state, contact);
  if (!channels.sms && !channels.email) return hold();

  return {
    next: {
      ...state,
      held: 0,
      lastAlertAt: now.toISOString(),
      smsSent: state.smsSent + (channels.sms ? 1 : 0),
      emailsSent: state.emailsSent + (channels.email ? 1 : 0),
    },
    ...channels,
    alsoWaiting: state.held,
  };
}

/** The morning summary for requests still held. Nothing to send when none are held or every channel is off. */
export function planSummary(state: AlertState, contact: Contact, now: Date): AlertPlan {
  if (state.held === 0) return { next: state, sms: false, email: false, alsoWaiting: 0 };
  const channels = openChannels(state, contact);
  if (!channels.sms && !channels.email) return { next: { ...state, held: state.sms || state.email ? state.held : 0 }, sms: false, email: false, alsoWaiting: 0 };
  return {
    next: {
      ...state,
      held: 0,
      lastAlertAt: now.toISOString(),
      smsSent: state.smsSent + (channels.sms ? 1 : 0),
      emailsSent: state.emailsSent + (channels.email ? 1 : 0),
    },
    ...channels,
    alsoWaiting: state.held,
  };
}

// ---------- Wording ----------

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** One line naming the place: "Lilac Court, Flat 2". */
function place(item: AlertItem): string {
  const property = clip(item.propertyName || 'your property', 24);
  return item.type === 'report' && item.unit ? `${property}, ${clip(item.unit, 12)}` : property;
}

/** The place in full, for emails. */
function fullPlace(item: AlertItem): string {
  const property = item.propertyName || 'your property';
  return item.type === 'report' && item.unit ? `${property}, ${item.unit}` : property;
}

function waitingLine(count: number): string {
  return count > 0 ? ` ${count} more waiting.` : '';
}

/**
 * A text to the landlord. No names, phone numbers or descriptions: texts are
 * less private than the app, so they say what and where, and point to Requests.
 */
export function alertSms(item: AlertItem, alsoWaiting: number, host: string): string {
  const where = place(item);
  const what =
    item.type === 'application'
      ? `New ${item.waitingList ? 'waiting list request' : 'rental application'} for ${where}.`
      : isEmergency(item)
        ? `EMERGENCY reported at ${where}: ${clip(item.category, 24)}.`
        : `New ${item.kind === 'complaint' ? 'complaint' : 'repair report'} at ${where}: ${clip(item.category, 24)}.`;
  return `Assetta: ${what}${waitingLine(alsoWaiting)} See ${host}/requests`;
}

export function summarySms(count: number, host: string): string {
  return `Assetta: ${count} new request${count === 1 ? ' is' : 's are'} waiting for you. See ${host}/requests`;
}

export function alertSubject(item: AlertItem): string {
  if (item.type === 'application') return `New ${item.waitingList ? 'waiting list request' : 'application'} for ${item.propertyName || 'your property'}`;
  const what = item.kind === 'complaint' ? 'complaint' : 'repair report';
  return isEmergency(item) ? `Emergency at ${fullPlace(item)}: ${item.category}` : `New ${what} at ${fullPlace(item)}: ${item.category}`;
}

function rows(pairs: [string, string][]): string {
  const filled = pairs.filter(([, value]) => value);
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:0 0 16px 0;font-size:14px;">${filled
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#64748B;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`
    )
    .join('')}</table>`;
}

const URGENCY_WORDS: Record<TicketUrgency, string> = { emergency: 'Emergency', high: 'Urgent', normal: 'Routine' };

/** The email to the landlord. Every value from a public form is escaped. */
export function alertEmailHtml(item: AlertItem, alsoWaiting: number, appUrl: string): string {
  const waiting = alsoWaiting > 0 ? `<p style="margin:0 0 16px 0;">${alsoWaiting} more request${alsoWaiting === 1 ? '' : 's'} arrived since your last alert. You will find ${alsoWaiting === 1 ? 'it' : 'them'} in Requests too.</p>` : '';
  const footerHtml = `You receive this because request alerts are on for your Assetta account. <a href="${escapeHtml(appUrl)}/settings?tab=preferences" style="color:#00144A;">Change alerts</a>.`;

  if (item.type === 'application') {
    return renderEmail({
      preheader: `${item.name} applied for ${item.propertyName}`,
      eyebrow: item.waitingList ? 'Waiting list' : 'New application',
      heading: `${item.name} wants to rent at ${item.propertyName || 'your property'}`,
      bodyHtml:
        rows([
          ['Looking for', item.desiredUnit],
          ['Move in from', item.moveInDate],
          ['People', item.occupants ? String(item.occupants) : ''],
          ['Reference', item.reference],
        ]) + waiting,
      action: { label: 'Open Requests', href: `${appUrl}/requests` },
      footerHtml,
    });
  }

  const emergency = isEmergency(item);
  const notice = emergency
    ? `<p style="margin:0 0 16px 0;padding:12px 14px;border-radius:10px;background:#FEF2F2;color:#991B1B;font-weight:600;">The resident marked this as an emergency. Contact them, or arrange help, as soon as you can.</p>`
    : '';
  return renderEmail({
    preheader: `${item.category} at ${fullPlace(item)}`,
    eyebrow: emergency ? 'Emergency report' : item.kind === 'complaint' ? 'New complaint' : 'New repair report',
    heading: `${item.category} at ${fullPlace(item)}`,
    bodyHtml:
      notice +
      `<div style="margin:0 0 16px 0;padding:12px 14px;border-radius:10px;background:#F8FAFC;">${emailParagraphs(item.description)}</div>` +
      rows([
        ['Urgency', URGENCY_WORDS[item.urgency]],
        ['From', item.reporterName],
        ['Phone', item.verified ? "Matches a tenant's phone" : 'Does not match a tenant'],
        ['Reference', item.reference],
      ]) +
      waiting,
    action: { label: 'Open Requests', href: `${appUrl}/requests` },
    footerHtml,
  });
}

export function summaryEmailHtml(count: number, appUrl: string): string {
  return renderEmail({
    eyebrow: 'Requests',
    heading: `${count} new request${count === 1 ? ' is' : 's are'} waiting`,
    bodyHtml: `<p style="margin:0 0 16px 0;">${count === 1 ? 'A request' : 'Some requests'} arrived after your last alert. Open Requests to see ${count === 1 ? 'it' : 'them'}.</p>`,
    action: { label: 'Open Requests', href: `${appUrl}/requests` },
    footerHtml: `You receive this because request alerts are on for your Assetta account. <a href="${escapeHtml(appUrl)}/settings?tab=preferences" style="color:#00144A;">Change alerts</a>.`,
  });
}

export function testEmailHtml(appUrl: string): string {
  return renderEmail({
    eyebrow: 'Test',
    heading: 'Request alerts will arrive here',
    bodyHtml: `<p style="margin:0 0 16px 0;">This is a test from Assetta. When residents report a problem or someone applies through one of your QR codes, you will hear about it at this address.</p>`,
    action: { label: 'Open Requests', href: `${appUrl}/requests` },
    footerHtml: `<a href="${escapeHtml(appUrl)}/settings?tab=preferences" style="color:#00144A;">Change alerts</a>.`,
  });
}
