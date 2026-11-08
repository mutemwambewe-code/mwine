// Checks firestore.rules against the local Firestore emulator.
//
//   bun run test:rules
//
// Needs Java and the Firebase CLI. It runs only inside the emulator, on the
// demo-assetta project, so it can never touch production data.

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host) {
  console.error('Run this through `bun run test:rules`, which starts the Firestore emulator.');
  process.exit(2);
}

const PROJECT = 'demo-assetta';
const base = `http://${host}/v1/projects/${PROJECT}/databases/(default)/documents`;
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
// The emulator accepts unsigned tokens. "owner" is its built-in admin, which skips the rules.
const tokenFor = (uid) =>
  uid === 'owner'
    ? 'owner'
    : `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: uid, user_id: uid, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}` })}.`;

const str = (value) => ({ stringValue: value });
const int = (value) => ({ integerValue: String(value) });
const bool = (value) => ({ booleanValue: value });
const map = (fields) => ({ mapValue: { fields } });
const units = (count) => ({
  arrayValue: { values: Array.from({ length: count }, (_, i) => map({ id: str(`u${i}`), label: str(`Flat ${i + 1}`) })) },
});

async function call(method, path, uid, fields) {
  const headers = { 'content-type': 'application/json' };
  if (uid) headers.authorization = `Bearer ${tokenFor(uid)}`;
  const response = await fetch(`${base}/${path}`, { method, headers, body: fields ? JSON.stringify({ fields }) : undefined });
  return response.status;
}

/** Changes only the named fields of an existing document. */
const update = (path, uid, fields) =>
  call('PATCH', `${path}?${Object.keys(fields).map((key) => `updateMask.fieldPaths=${key}`).join('&')}`, uid, fields);

async function query(uid, collectionId, ownerUid) {
  const structuredQuery = { from: [{ collectionId }] };
  if (ownerUid) {
    structuredQuery.where = { fieldFilter: { field: { fieldPath: 'ownerUid' }, op: 'EQUAL', value: str(ownerUid) } };
  }
  const response = await fetch(`${base}:runQuery`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenFor(uid)}` },
    body: JSON.stringify({ structuredQuery }),
  });
  return response.status;
}

const QR_TICKET = 'users/alice/maintenance_tickets/qr1';
const APPLICATION = 'users/alice/tenant_applications/app1';

async function seed() {
  const writes = [
    ['qr_codes/aliceToken', { ownerUid: str('alice'), propertyId: str('p1'), type: str('report'), status: str('active'), scanCount: int(0) }],
    [QR_TICKET, { source: str('qr'), verified: bool(false), status: str('open'), description: str('Kitchen tap leaking'), reporterPhone: str('+260971234567'), reference: str('AST-4F7K2'), cost: int(0) }],
    [APPLICATION, { status: str('new'), name: str('Applicant'), phone: str('+260971234567') }],
    ['rate_limits/x', { count: int(1) }],
    ['qr_dedupe/x', { recordId: str('qr1') }],
    ['qr_tracking/x', { ownerUid: str('alice'), ticketId: str('qr1') }],
    ['qr_slots/alice:p1:report', { ownerUid: str('alice'), token: str('aliceToken'), changesToday: int(1) }],
  ];
  for (const [path, fields] of writes) {
    const status = await call('PATCH', path, 'owner', fields);
    if (status !== 200) throw new Error(`Could not seed ${path}: ${status}`);
  }
}

const checks = [
  // Profiles and access fields
  ['signed-out visitor cannot read a profile', () => call('GET', 'users/alice'), false],
  ['user can create their own plain profile', () => call('PATCH', 'users/alice', 'alice', { name: str('Alice') }), true],
  ['user can read their own profile', () => call('GET', 'users/alice', 'alice'), true],
  ['user cannot read another profile', () => call('GET', 'users/alice', 'bob'), false],
  ['new profile cannot start as ADMIN', () => call('PATCH', 'users/carol', 'carol', { role: str('ADMIN') }), false],
  ['new profile cannot start as ACTIVE', () => call('PATCH', 'users/dave', 'dave', { subscription_status: str('ACTIVE') }), false],
  ['user cannot promote themselves to ADMIN', () => update('users/alice', 'alice', { role: str('ADMIN') }), false],
  ['user cannot activate their own subscription', () => update('users/alice', 'alice', { subscription_status: str('ACTIVE') }), false],
  ['user can change an ordinary profile field', () => update('users/alice', 'alice', { name: str('Alice B') }), true],
  ['browser cannot change rent payment details', () => update('users/alice', 'alice', { rent_payment_details: map({ bankAccountNumber: str('999') }) }), false],
  ['new profile cannot carry payment details', () => call('PATCH', 'users/erin', 'erin', { name: str('Erin'), rent_payment_details: map({}) }), false],
  ['new profile cannot carry a consent record', () => call('PATCH', 'users/frank', 'frank', { name: str('Frank'), legal_consent: map({ version: str('2026-11-07') }) }), false],
  ['browser cannot write its own consent record', () => update('users/alice', 'alice', { legal_consent: map({ version: str('2026-11-07') }) }), false],
  ['browser cannot rewrite its consent history', () => update('users/alice', 'alice', { legal_consent_history: { arrayValue: { values: [] } } }), false],
  ['browser cannot fake a deletion request', () => update('users/alice', 'alice', { deletion_requested_at: str('2026-11-07T00:00:00Z') }), false],

  // Properties and units
  ['user can add a property with whole units', () => call('PATCH', 'users/alice/properties/p1', 'alice', { units: int(4) }), true],
  ['negative units are refused', () => call('PATCH', 'users/alice/properties/p2', 'alice', { units: int(-5) }), false],
  ['user cannot write into another account', () => call('PATCH', 'users/alice/properties/p3', 'bob', { units: int(1) }), false],
  ['property with matching unit list is allowed', () => call('PATCH', 'users/alice/properties/p4', 'alice', { units: int(2), unitList: units(2) }), true],
  ['unit list longer than the count is refused', () => call('PATCH', 'users/alice/properties/p5', 'alice', { units: int(1), unitList: units(3) }), false],
  ['unit list shorter than the count is refused', () => call('PATCH', 'users/alice/properties/p6', 'alice', { units: int(5), unitList: units(2) }), false],
  ['unit list must be a list', () => call('PATCH', 'users/alice/properties/p7', 'alice', { units: int(1), unitList: str('A1') }), false],
  ['old property without a list still works', () => call('PATCH', 'users/alice/properties/p8', 'alice', { units: int(7) }), true],

  // Server-only records
  ['user cannot forge a subscription record', () => call('PATCH', 'users/alice/subscriptions/s1', 'alice', { status: str('ACTIVE') }), false],
  ['user cannot forge a payment record', () => call('PATCH', 'users/alice/payments/x', 'alice', { amount: int(1) }), false],
  ['top-level payments are closed', () => call('GET', 'payments/x', 'alice'), false],
  ['billing_profiles is closed', () => call('GET', 'billing_profiles/alice', 'alice'), false],
  ['usage is closed', () => call('GET', 'usage/alice', 'alice'), false],
  ['trial_grants cannot be written', () => call('PATCH', 'trial_grants/alice', 'alice', { used: int(0) }), false],
  ['rate_limits is closed', () => call('GET', 'rate_limits/x', 'alice'), false],
  ['qr_dedupe is closed', () => call('GET', 'qr_dedupe/x', 'alice'), false],
  ['qr_tracking is closed', () => call('GET', 'qr_tracking/x', 'alice'), false],
  ['qr_slots is closed, even to its owner', () => call('GET', 'qr_slots/alice:p1:report', 'alice'), false],
  ['qr_slots cannot be written', () => update('qr_slots/alice:p1:report', 'alice', { changesToday: int(0) }), false],

  // QR codes
  ['owner can read their own QR code', () => call('GET', 'qr_codes/aliceToken', 'alice'), true],
  ['owner can list their own QR codes', () => query('alice', 'qr_codes', 'alice'), true],
  ['another user cannot read the code', () => call('GET', 'qr_codes/aliceToken', 'bob'), false],
  ['another user cannot list the codes', () => query('bob', 'qr_codes', 'alice'), false],
  ['listing every code is refused', () => query('alice', 'qr_codes'), false],
  ['a signed-out visitor cannot read a code', () => call('GET', 'qr_codes/aliceToken'), false],
  ['owner cannot create a code', () => call('PATCH', 'qr_codes/forged', 'alice', { ownerUid: str('alice'), status: str('active') }), false],
  ['owner cannot reactivate or change a code', () => update('qr_codes/aliceToken', 'alice', { status: str('active') }), false],
  ['owner cannot delete a code', () => call('DELETE', 'qr_codes/aliceToken', 'alice'), false],
  ['owner cannot change a scan count', () => update('qr_codes/aliceToken', 'alice', { scanCount: int(9999) }), false],

  // Tenant applications
  ['a client cannot create an application', () => call('PATCH', 'users/alice/tenant_applications/forged', 'alice', { status: str('new') }), false],
  ['owner can read an application', () => call('GET', APPLICATION, 'alice'), true],
  ['another user cannot read it', () => call('GET', APPLICATION, 'bob'), false],
  ['another user cannot change it', () => update(APPLICATION, 'bob', { status: str('declined') }), false],
  ['owner can change the status', () => update(APPLICATION, 'alice', { status: str('contacted') }), true],
  ['owner can add notes', () => update(APPLICATION, 'alice', { notes: str('Called on Monday') }), true],
  ['an unknown status is refused', () => update(APPLICATION, 'alice', { status: str('hired') }), false],
  ["owner cannot change what the applicant wrote", () => update(APPLICATION, 'alice', { phone: str('+260970000000') }), false],
  ['notes are capped at 2,000 characters', () => update(APPLICATION, 'alice', { notes: str('x'.repeat(2001)) }), false],

  // Maintenance tickets
  ['owner can log a ticket by hand', () => call('PATCH', 'users/alice/maintenance_tickets/m1', 'alice', { source: str('manual'), status: str('open'), description: str('Gate motor'), cost: int(0) }), true],
  ['a ticket with no source counts as by hand', () => call('PATCH', 'users/alice/maintenance_tickets/m2', 'alice', { status: str('open'), description: str('Bulb') }), true],
  ['a client cannot create a QR ticket', () => call('PATCH', 'users/alice/maintenance_tickets/m3', 'alice', { source: str('qr'), status: str('open') }), false],
  ['a client cannot create a verified ticket', () => call('PATCH', 'users/alice/maintenance_tickets/m4', 'alice', { verified: bool(true), status: str('open') }), false],
  ['a client cannot invent a tracking link', () => call('PATCH', 'users/alice/maintenance_tickets/m5', 'alice', { trackingToken: str('x'), status: str('open') }), false],
  ['an unknown ticket status is refused', () => call('PATCH', 'users/alice/maintenance_tickets/m6', 'alice', { status: str('done') }), false],
  ['a negative cost is refused', () => call('PATCH', 'users/alice/maintenance_tickets/m7', 'alice', { status: str('open'), cost: int(-5) }), false],
  ['owner can triage a QR report', () => update(QR_TICKET, 'alice', { status: str('in_progress'), cost: int(250), urgency: str('high') }), true],
  ['owner cannot mark a QR report verified', () => update(QR_TICKET, 'alice', { verified: bool(true) }), false],
  ['owner cannot rewrite a QR report', () => update(QR_TICKET, 'alice', { description: str('Nothing wrong') }), false],
  ["owner cannot change a QR report's phone", () => update(QR_TICKET, 'alice', { reporterPhone: str('+260970000000') }), false],
  ['owner cannot change when a reporter consented', () => update(QR_TICKET, 'alice', { consentAt: str('2020-01-01T00:00:00.000Z') }), false],
  ['owner cannot change the age confirmation', () => update(QR_TICKET, 'alice', { adultConfirmed: bool(false) }), false],
  ['owner can link a QR report to a tenant', () => update(QR_TICKET, 'alice', { tenantId: str('t1') }), true],
  ['owner cannot turn a QR report into a manual one', () => update(QR_TICKET, 'alice', { source: str('manual') }), false],
  ['owner can edit a ticket they logged', () => update('users/alice/maintenance_tickets/m1', 'alice', { description: str('Gate motor and remote') }), true],
  ['another user cannot read tickets', () => call('GET', QR_TICKET, 'bob'), false],
  ['another user cannot delete tickets', () => call('DELETE', QR_TICKET, 'bob'), false],

  // Deletion, last, as it removes the records above
  ['owner can delete an application', () => call('DELETE', APPLICATION, 'alice'), true],
  ['owner can delete a ticket', () => call('DELETE', QR_TICKET, 'alice'), true],
];

let failed = 0;
await seed();
for (const [name, run, expected] of checks) {
  const status = await run();
  const ok = (status !== 403) === expected && status < 500;
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${status}] ${name}`);
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed ? 1 : 0);
