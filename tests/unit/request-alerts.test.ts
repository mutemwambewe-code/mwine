import { describe, expect, test } from 'bun:test';
import {
  ALERT_EMAILS_PER_DAY,
  ALERT_QUIET_MINUTES,
  ALERT_SMS_PER_DAY,
  alertEmailHtml,
  alertSms,
  normaliseAlertState,
  planAlert,
  planSummary,
  summarySms,
  type AlertItem,
  type AlertState,
} from '@/lib/requests/alert-plan';

const NOW = new Date('2026-11-08T10:00:00Z');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const contact = { phone: '+260971234567', email: 'owner@example.com' };
const fresh = (change: Partial<AlertState> = {}): AlertState => ({ ...normaliseAlertState(undefined, NOW), ...change });

const report: AlertItem = {
  type: 'report', propertyName: 'Lilac Court', unit: 'Flat 2', kind: 'maintenance', category: 'Plumbing', urgency: 'normal',
  reporterName: 'Mutale Banda', verified: true, description: 'Kitchen tap leaking.', reference: 'AST-7KQ2M',
};
const emergency: AlertItem = { ...report, urgency: 'emergency' };
const application: AlertItem = {
  type: 'application', propertyName: 'Lilac Court', name: 'Natasha Mwila', waitingList: false, desiredUnit: '2 bed', moveInDate: '2026-12-01', occupants: 3, reference: 'AST-2BC7D',
};

describe('planAlert', () => {
  test('alerts are on by default, and the first request goes out at once on both channels', () => {
    const plan = planAlert(fresh(), contact, report, NOW);
    expect(plan).toMatchObject({ sms: true, email: true, alsoWaiting: 0 });
    expect(plan.next).toMatchObject({ smsSent: 1, emailsSent: 1, held: 0, lastAlertAt: NOW.toISOString() });
  });

  test('requests within the quiet period are held, then mentioned in the next alert', () => {
    let state = planAlert(fresh(), contact, report, NOW).next;
    for (const minutes of [5, 10]) {
      const plan = planAlert(state, contact, application, later(minutes));
      expect(plan.sms || plan.email).toBe(false);
      state = plan.next;
    }
    expect(state.held).toBe(2);
    const next = planAlert(state, contact, report, later(ALERT_QUIET_MINUTES + 1));
    expect(next).toMatchObject({ sms: true, email: true, alsoWaiting: 2 });
    expect(next.next.held).toBe(0);
  });

  test('emergencies skip the quiet period, but still count toward the cap', () => {
    const state = planAlert(fresh(), contact, report, NOW).next;
    const plan = planAlert(state, contact, emergency, later(1));
    expect(plan).toMatchObject({ sms: true, email: true });
    expect(planAlert(fresh({ smsSent: ALERT_SMS_PER_DAY }), contact, emergency, NOW)).toMatchObject({ sms: false, email: true });
  });

  test('once both caps are reached, requests are held for the morning', () => {
    const plan = planAlert(fresh({ smsSent: ALERT_SMS_PER_DAY, emailsSent: ALERT_EMAILS_PER_DAY }), contact, emergency, NOW);
    expect(plan).toMatchObject({ sms: false, email: false });
    expect(plan.next.held).toBe(1);
  });

  test('a channel that is off, or has no address, is not used', () => {
    expect(planAlert(fresh({ sms: false }), contact, report, NOW)).toMatchObject({ sms: false, email: true });
    expect(planAlert(fresh(), { email: 'owner@example.com' }, report, NOW)).toMatchObject({ sms: false, email: true });
  });

  test('with every channel off, nothing is sent or held', () => {
    const plan = planAlert(fresh({ sms: false, email: false }), contact, emergency, NOW);
    expect(plan).toMatchObject({ sms: false, email: false });
    expect(plan.next.held).toBe(0);
  });

  test('daily counts start again on a new Lusaka day', () => {
    const yesterday = { ...fresh({ smsSent: ALERT_SMS_PER_DAY, emailsSent: 5, held: 2 }), day: '2026-11-07' };
    expect(normaliseAlertState(yesterday, NOW)).toMatchObject({ smsSent: 0, emailsSent: 0, held: 2, day: '2026-11-08' });
    // 23:30 UTC is already the next day in Lusaka (UTC+2).
    expect(normaliseAlertState(undefined, new Date('2026-11-08T23:30:00Z')).day).toBe('2026-11-09');
  });

  test('a saved alert number is cleaned', () => {
    expect(normaliseAlertState({ phone: '0971 234 567' }, NOW).phone).toBe('+260971234567');
    expect(normaliseAlertState({ phone: 'call me' }, NOW).phone).toBeNull();
  });
});

describe('planSummary', () => {
  test('sends one summary for held requests, and nothing when none are held', () => {
    expect(planSummary(fresh(), contact, NOW)).toMatchObject({ sms: false, email: false });
    const plan = planSummary(fresh({ held: 3 }), contact, NOW);
    expect(plan).toMatchObject({ sms: true, email: true, alsoWaiting: 3 });
    expect(plan.next.held).toBe(0);
  });

  test('with every channel off, the held count is cleared', () => {
    expect(planSummary(fresh({ held: 3, sms: false, email: false }), contact, NOW).next.held).toBe(0);
  });
});

describe('wording', () => {
  test('texts say what and where, fit one SMS, and carry no names, numbers or descriptions', () => {
    const long: AlertItem = { ...emergency, propertyName: 'The Very Long Named Residential Apartments of Kabulonga', unit: 'Penthouse Suite 12B', category: 'Doors, windows and locks' };
    for (const item of [report, emergency, application, long]) {
      const text = alertSms(item, 12, 'assetta.site');
      expect(text.length).toBeLessThanOrEqual(160);
      expect(text).not.toContain('Mutale');
      expect(text).not.toContain('Natasha');
      expect(text).not.toContain('leaking');
      expect(text).toContain('assetta.site/requests');
    }
    expect(alertSms(emergency, 0, 'assetta.site')).toBe('Assetta: EMERGENCY reported at Lilac Court, Flat 2: Plumbing. See assetta.site/requests');
    expect(alertSms(report, 2, 'assetta.site')).toContain('2 more waiting.');
    expect(summarySms(1, 'assetta.site')).toBe('Assetta: 1 new request is waiting for you. See assetta.site/requests');
  });

  test('emails escape everything a resident or applicant typed', () => {
    const hostile: AlertItem = { ...report, category: 'Plumbing', reporterName: '<img src=x onerror=alert(1)>', description: '<script>steal()</script>', propertyName: 'A & B <Court>' };
    const html = alertEmailHtml(hostile, 0, 'https://assetta.site');
    expect(html).not.toContain('<script>steal');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;');
    const app = alertEmailHtml({ ...application, name: '"><svg onload=x>' }, 0, 'https://assetta.site');
    expect(app).not.toContain('<svg onload');
  });
});
