// Gives one account free access to every feature, by setting its role to ADMIN.
// Only the server can write this role, so this must run with the Admin SDK.
//
//   node scripts/grant-owner.mjs                  Lists current ADMIN accounts.
//   node scripts/grant-owner.mjs you@example.com  Makes that account the only ADMIN.
//
// Reads FIREBASE_SERVICE_ACCOUNT_KEY from .env.local. The account must already
// exist and its email must be verified, which proves the address belongs to you.

import { readFileSync } from 'node:fs';
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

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

const app = initializeApp({ credential: cert(readServiceAccount()) });
const auth = getAuth(app);
const db = getFirestore(app);

async function listAdmins() {
    const admins = await db.collection('users').where('role', '==', 'ADMIN').get();
    return admins.docs.map((doc) => ({ uid: doc.id, email: doc.data().email ?? '(no email)' }));
}

const email = process.argv[2];

if (!email) {
    const admins = await listAdmins();
    console.log(`ADMIN accounts: ${admins.length}`);
    admins.forEach((admin) => console.log(`- ${admin.email} (${admin.uid})`));
    process.exit(0);
}

const account = await auth.getUserByEmail(email);
if (!account.emailVerified) {
    throw new Error(`${email} is not verified. Verify it first, then run this again.`);
}

const batch = db.batch();

for (const admin of await listAdmins()) {
    if (admin.uid !== account.uid) {
        batch.set(db.collection('users').doc(admin.uid), { role: 'USER' }, { merge: true });
        console.log(`Removed ADMIN from ${admin.email}`);
    }
}

batch.set(db.collection('users').doc(account.uid), { role: 'ADMIN', email: account.email }, { merge: true });
await batch.commit();

console.log(`${email} is now the only ADMIN account.`);
