// Erases one account after a deletion request (Data Protection Act, s60).
//
//   bun scripts/erase-account.ts <uid>                          Shows what would be erased. Changes nothing.
//   bun scripts/erase-account.ts <uid> --erase --email=<email>  Erases it, then deletes the sign-in.
//
// The uid and email are in the "Account deletion request" email. The email must
// match the account, so the wrong account cannot be erased by a typo. Owner
// (ADMIN) accounts are refused. Subscription payment records are kept for tax
// law, without personal details. Reads FIREBASE_SERVICE_ACCOUNT_KEY from .env.local.

import { readFileSync } from 'node:fs';
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { eraseAccount } from '../src/lib/erase-account';

function readServiceAccount() {
  const env = readFileSync('.env.local', 'utf8');
  const line = env.split(/\r?\n/).find((entry) => entry.startsWith('FIREBASE_SERVICE_ACCOUNT_KEY='));
  const value = line?.slice('FIREBASE_SERVICE_ACCOUNT_KEY='.length).trim();
  if (!value) {
    console.error('Paste the service account JSON into FIREBASE_SERVICE_ACCOUNT_KEY in .env.local first.');
    process.exit(1);
  }
  return JSON.parse(value.replace(/^'|'$/g, ''));
}

const [uid, ...flags] = process.argv.slice(2);
if (!uid) {
  console.error('Usage: bun scripts/erase-account.ts <uid> [--erase --email=<account email>]');
  process.exit(1);
}
const erase = flags.includes('--erase');
const typedEmail = flags.find((flag) => flag.startsWith('--email='))?.slice('--email='.length).trim().toLowerCase() ?? '';

const app = initializeApp({ credential: cert(readServiceAccount()) });
const auth = getAuth(app);
const db = getFirestore(app);

const account = await auth.getUser(uid).catch(() => null);
const profile = (await db.collection('users').doc(uid).get()).data();
if (profile?.role === 'ADMIN') {
  console.error('This is an owner (ADMIN) account, so it is not erased. Move ADMIN to another account with scripts/grant-owner.mjs first.');
  process.exit(1);
}

const requested = profile?.deletion_requested_at ? `deletion requested ${profile.deletion_requested_at}` : 'no deletion request on record';
console.log(`Account ${uid}: ${account?.email ?? 'no sign-in found'}, ${requested}`);

if (erase && account && typedEmail !== (account.email ?? '').toLowerCase()) {
  console.error('Add --email=<the account email> to confirm which account to erase.');
  process.exit(1);
}

const report = await eraseAccount(db, uid, { dryRun: !erase });
for (const [name, count] of Object.entries(report.found)) {
  if (count > 0) console.log(`  ${name}: ${count}`);
}
console.log(`  payments kept for tax records: ${report.paymentsKept}`);

if (!erase) {
  console.log('\nNothing was changed. Add --erase --email=<account email> to erase.');
  process.exit(0);
}

if (account) await auth.deleteUser(uid);
console.log('\nErased, including the sign-in. Confirm to the account holder by email, within 30 days of the request.');
process.exit(0);
