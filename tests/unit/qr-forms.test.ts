import { describe, expect, test } from 'bun:test';
import { FORM_MESSAGES, composePhone, lusakaDate, parseApplication } from '@/lib/qr/forms';
import { clientIp, turnstileMode, turnstileSiteKey, verifyTurnstile } from '@/lib/qr/protect';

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
  const keys = { TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET_KEY: 'secret' } as NodeJS.ProcessEnv;

  test('the check is on with keys, and off only outside production when asked', () => {
    expect(turnstileMode({ ...keys, NODE_ENV: 'production' })).toBe('on');
    expect(turnstileMode({ NODE_ENV: 'development', TURNSTILE_DISABLED: 'true' } as NodeJS.ProcessEnv)).toBe('off');
    expect(turnstileMode({ NODE_ENV: 'production', TURNSTILE_DISABLED: 'true' } as NodeJS.ProcessEnv)).toBe('unavailable');
    expect(turnstileMode({ NODE_ENV: 'production', TURNSTILE_SITE_KEY: 'site' } as NodeJS.ProcessEnv)).toBe('unavailable');
    expect(turnstileSiteKey({ ...keys, NODE_ENV: 'production' })).toBe('site');
    expect(turnstileSiteKey({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toBeNull();
  });

  const answering = (body: unknown, fail = false) =>
    (async () => {
      if (fail) throw new Error('network');
      return new Response(JSON.stringify(body));
    }) as unknown as typeof fetch;

  test('passes only when Cloudflare says success', async () => {
    const env = { ...keys, NODE_ENV: 'production' } as NodeJS.ProcessEnv;
    expect(await verifyTurnstile('t', '1.2.3.4', 'k', env, answering({ success: true }))).toBe(true);
    expect(await verifyTurnstile('t', '1.2.3.4', 'k', env, answering({ success: false }))).toBe(false);
    expect(await verifyTurnstile('t', null, 'k', env, answering({ success: 'true' }))).toBe(false);
    expect(await verifyTurnstile('t', null, 'k', env, answering({}, true))).toBe(false);
    expect(await verifyTurnstile('', null, 'k', env, answering({ success: true }))).toBe(false);
  });

  test('fails closed without keys in production', async () => {
    const env = { NODE_ENV: 'production' } as NodeJS.ProcessEnv;
    expect(await verifyTurnstile('t', null, 'k', env, answering({ success: true }))).toBe(false);
  });
});

test('clientIp prefers the platform header and caps the length', () => {
  expect(clientIp(new Headers({ 'x-real-ip': '203.0.113.9', 'x-forwarded-for': '1.1.1.1' }))).toBe('203.0.113.9');
  expect(clientIp(new Headers({ 'x-forwarded-for': '198.51.100.7, 10.0.0.1' }))).toBe('198.51.100.7');
  expect(clientIp(new Headers())).toBeNull();
  expect(clientIp(new Headers({ 'x-real-ip': 'x'.repeat(200) }))?.length).toBe(64);
});
