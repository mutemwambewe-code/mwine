import { describe, expect, test } from 'bun:test';
import { FORM_MESSAGES, REPORT_MESSAGES, composePhone, lusakaDate, parseApplication, parseReport, reportUnit } from '@/lib/qr/forms';
import { UNIT_ELSEWHERE } from '@/lib/qr/shared';
import { ASSETTA_TURNSTILE_SITE_KEY, clientIp, turnstileHostnames, turnstileMode, turnstileSiteKey, verifyTurnstile } from '@/lib/qr/protect';

const NOW = new Date('2026-11-08T10:00:00Z');

const valid = {
  token: 'AbCdEfGhIjKlMnOpQrSt_-',
  idempotencyKey: 'k3y_k3y_k3y_k3y_k3y_',
  turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX',
  hp: '',
  name: '  Chanda Mwila ',
  country: 'ZM',
  phone: '097 123 4567',
  email: '',
  desiredUnit: '2-bedroom flat',
  moveInDate: '2026-12-01',
  occupants: 3,
  message: 'Working at the hospital nearby.',
  consent: true,
  adult: true,
};

describe('composePhone', () => {
  test.each([
    ['ZM', '0971234567', '+260971234567'],
    ['ZM', '971 234 567', '+260971234567'],
    ['ZM', '+260 97 123 4567', '+260971234567'],
    ['ZM', '00260971234567', '+260971234567'],
    ['KE', '0712345678', '+254712345678'],
    ['XX', '0971234567', '+260971234567'],
  ])('%s %s becomes %s', (country, typed, expected) => {
    expect(composePhone(country, typed)).toBe(expected);
  });

  test.each(['', '123', 'call me', '+1'])('%p is refused', (typed) => {
    expect(composePhone('ZM', typed)).toBe('');
  });
});

describe('parseApplication', () => {
  test('a good application is trimmed, typed and keeps its normalised phone', () => {
    const result = parseApplication(valid, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.name).toBe('Chanda Mwila');
    expect(result.value.phoneKey).toBe('+260971234567');
    expect(result.value.occupants).toBe(3);
  });

  test('an owner or property sent by the visitor is dropped', () => {
    const result = parseApplication({ ...valid, ownerUid: 'attacker', propertyId: 'elsewhere', status: 'approved' }, NOW);
    expect(result.ok).toBe(true);
    if (result.ok) expect(Object.keys(result.value)).not.toContain('ownerUid');
    if (result.ok) expect(Object.keys(result.value)).not.toContain('status');
  });

  test.each([
    ['name', { name: 'A' }, FORM_MESSAGES.name],
    ['name', { name: 'x'.repeat(81) }, FORM_MESSAGES.tooLong],
    ['phone', { phone: '12' }, FORM_MESSAGES.phone],
    ['email', { email: 'not-an-email' }, FORM_MESSAGES.email],
    ['moveInDate', { moveInDate: '2026-11-07' }, FORM_MESSAGES.moveInDate],
    ['moveInDate', { moveInDate: '2026-02-30' }, FORM_MESSAGES.moveInDate],
    ['moveInDate', { moveInDate: '2030-01-01' }, FORM_MESSAGES.moveInDate],
    ['occupants', { occupants: 0 }, FORM_MESSAGES.occupants],
    ['occupants', { occupants: 21 }, FORM_MESSAGES.occupants],
    ['occupants', { occupants: 2.5 }, FORM_MESSAGES.occupants],
    ['message', { message: 'x'.repeat(1001) }, FORM_MESSAGES.tooLong],
    ['consent', { consent: false }, FORM_MESSAGES.consent],
    ['adult', { adult: false }, FORM_MESSAGES.adult],
    ['idempotencyKey', { idempotencyKey: '../x' }, undefined],
  ])('%s is checked (%p)', (field, change, message) => {
    const result = parseApplication({ ...valid, ...change }, NOW);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fields[field]).toBeDefined();
      if (message) expect(result.fields[field]).toBe(message);
    }
  });

  test("today in Lusaka is a valid move-in date", () => {
    expect(parseApplication({ ...valid, moveInDate: lusakaDate(NOW) }, NOW).ok).toBe(true);
  });

  test('non-objects are refused', () => {
    expect(parseApplication(null, NOW).ok).toBe(false);
    expect(parseApplication('text', NOW).ok).toBe(false);
  });
});

describe('Turnstile', () => {
  const live = { TURNSTILE_SECRET_KEY: 'real-secret', NODE_ENV: 'production' } as NodeJS.ProcessEnv;

  test('the check is on with a secret, and off only outside production when asked', () => {
    expect(turnstileMode(live)).toBe('on');
    expect(turnstileMode({ NODE_ENV: 'development', TURNSTILE_DISABLED: 'true' } as NodeJS.ProcessEnv)).toBe('off');
    expect(turnstileMode({ NODE_ENV: 'production', TURNSTILE_DISABLED: 'true' } as NodeJS.ProcessEnv)).toBe('unavailable');
    expect(turnstileMode({ NODE_ENV: 'production', TURNSTILE_SITE_KEY: 'site' } as NodeJS.ProcessEnv)).toBe('unavailable');
  });

  test('the site key defaults to the assetta.site widget and can be overridden', () => {
    expect(turnstileSiteKey(live)).toBe(ASSETTA_TURNSTILE_SITE_KEY);
    expect(turnstileSiteKey({ ...live, TURNSTILE_SITE_KEY: '1x00000000000000000000AA' })).toBe('1x00000000000000000000AA');
    expect(turnstileSiteKey({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toBeNull();
  });

  test('allowed hostnames follow the site address, or the explicit list', () => {
    expect([...turnstileHostnames(live)].sort()).toEqual(['assetta.site', 'www.assetta.site']);
    expect([...turnstileHostnames({ ...live, NEXT_PUBLIC_APP_URL: 'https://www.assetta.site' })].sort()).toEqual(['assetta.site', 'www.assetta.site']);
    expect([...turnstileHostnames({ ...live, TURNSTILE_HOSTNAMES: ' a.example , localhost,127.0.0.1' })]).toEqual(['a.example']);
    expect(turnstileHostnames({ NODE_ENV: 'development', TURNSTILE_HOSTNAMES: 'localhost' } as NodeJS.ProcessEnv).has('localhost')).toBe(true);
  });

  const answering = (body: unknown, { fail = false, status = 200 } = {}) =>
    (async () => {
      if (fail) throw new Error('network');
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
  const good = { success: true, action: 'apply', hostname: 'assetta.site' };

  test('passes only for a success solved for this form on this site', async () => {
    expect(await verifyTurnstile('t', '1.2.3.4', 'k', 'apply', live, answering(good))).toBe(true);
    expect(await verifyTurnstile('t', '1.2.3.4', 'k', 'apply', live, answering({ ...good, hostname: 'WWW.assetta.site' }))).toBe(true);
    expect(await verifyTurnstile('t', '1.2.3.4', 'k', 'apply', live, answering({ ...good, hostname: 'evil.example' }))).toBe(false);
    expect(await verifyTurnstile('t', '1.2.3.4', 'k', 'apply', live, answering({ ...good, action: 'report' }))).toBe(false);
    expect(await verifyTurnstile('t', '1.2.3.4', 'k', 'apply', live, answering({ ...good, success: false }))).toBe(false);
    expect(await verifyTurnstile('t', null, 'k', 'apply', live, answering({ ...good, success: 'true' }))).toBe(false);
    expect(await verifyTurnstile('t', null, 'k', 'apply', live, answering(good, { status: 500 }))).toBe(false);
    expect(await verifyTurnstile('t', null, 'k', 'apply', live, answering(good, { fail: true }))).toBe(false);
    expect(await verifyTurnstile('', null, 'k', 'apply', live, answering(good))).toBe(false);
    expect(await verifyTurnstile('x'.repeat(2049), null, 'k', 'apply', live, answering(good))).toBe(false);
  });

  test('Cloudflare test secrets skip the site and form checks', async () => {
    const test = { ...live, TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA' };
    expect(await verifyTurnstile('t', null, 'k', 'apply', test, answering({ success: true, hostname: 'example.com', action: '' }))).toBe(true);
  });

  test('fails closed without a secret in production', async () => {
    expect(await verifyTurnstile('t', null, 'k', 'apply', { NODE_ENV: 'production' } as NodeJS.ProcessEnv, answering(good))).toBe(false);
  });
});

test('clientIp prefers the platform header and caps the length', () => {
  expect(clientIp(new Headers({ 'x-real-ip': '203.0.113.9', 'x-forwarded-for': '1.1.1.1' }))).toBe('203.0.113.9');
  expect(clientIp(new Headers({ 'x-forwarded-for': '198.51.100.7, 10.0.0.1' }))).toBe('198.51.100.7');
  expect(clientIp(new Headers())).toBeNull();
  expect(clientIp(new Headers({ 'x-real-ip': 'x'.repeat(200) }))?.length).toBe(64);
});

describe('parseReport', () => {
  const report = {
    token: 'AbCdEfGhIjKlMnOpQrSt_-',
    idempotencyKey: 'r3p_r3p_r3p_r3p_r3p_',
    turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX',
    hp: '',
    kind: 'maintenance',
    category: 'Plumbing',
    urgency: 'high',
    unitId: 'u123',
    unit: '',
    description: '  Kitchen tap leaking since Monday. ',
    name: 'Chanda Mwila',
    country: 'ZM',
    phone: '0971234567',
    consent: true,
    adult: true,
  };

  test('a good report is trimmed and keeps its normalised phone', () => {
    const result = parseReport(report);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.description).toBe('Kitchen tap leaking since Monday.');
    expect(result.value.phoneKey).toBe('+260971234567');
  });

  test('an owner, property, status or verified flag sent by the visitor is dropped', () => {
    const result = parseReport({ ...report, ownerUid: 'x', propertyId: 'y', status: 'resolved', verified: true, tenantId: 't1' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      for (const key of ['ownerUid', 'propertyId', 'status', 'verified', 'tenantId']) expect(Object.keys(result.value)).not.toContain(key);
    }
  });

  test.each([
    ['kind', { kind: 'praise' }, REPORT_MESSAGES.kind],
    ['category', { category: 'Noise' }, REPORT_MESSAGES.category],
    ['category', { kind: 'complaint', category: 'Plumbing' }, REPORT_MESSAGES.category],
    ['urgency', { urgency: 'whenever' }, REPORT_MESSAGES.urgency],
    ['description', { description: 'bad' }, REPORT_MESSAGES.description],
    ['description', { description: 'x'.repeat(1001) }, FORM_MESSAGES.tooLong],
    ['unit', { unit: 'x'.repeat(61) }, FORM_MESSAGES.tooLong],
    ['name', { name: '' }, FORM_MESSAGES.name],
    ['phone', { phone: '12' }, FORM_MESSAGES.phone],
    ['consent', { consent: false }, FORM_MESSAGES.consent],
    ['adult', { adult: 'yes' }, FORM_MESSAGES.adult],
  ])('%s is checked (%p)', (field, change, message) => {
    const result = parseReport({ ...report, ...change });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fields[field]).toBe(message);
  });

  test('a complaint takes complaint categories', () => {
    expect(parseReport({ ...report, kind: 'complaint', category: 'Noise' }).ok).toBe(true);
  });
});

describe('reportUnit', () => {
  const units = [
    { id: 'u1', label: 'Flat 1' },
    { id: 'u2', label: 'Flat 2' },
  ];

  test('a named unit takes its label from the property, not the form', () => {
    expect(reportUnit(units, { unitId: 'u2', unit: 'Penthouse' })).toEqual({ unitId: 'u2', unit: 'Flat 2' });
  });

  test('somewhere else is allowed, and nothing picked or an unknown unit is refused', () => {
    expect(reportUnit(units, { unitId: UNIT_ELSEWHERE, unit: '' })).toEqual({ unit: '' });
    expect(reportUnit(units, { unitId: '', unit: '' })).toBeNull();
    expect(reportUnit(units, { unitId: 'u9', unit: '' })).toBeNull();
  });

  test('without named units the typed text is kept', () => {
    expect(reportUnit(null, { unitId: 'u1', unit: 'Flat 3' })).toEqual({ unit: 'Flat 3' });
  });
});
