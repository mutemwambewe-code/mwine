// Server-only. Do not import from client code or export from a 'use server' file.

import type { Firestore } from 'firebase-admin/firestore';
import type { Tenant } from '@/lib/types';
import { phoneKey, phoneVariants } from '@/lib/phone';

/**
 * Routes an incoming SMS to the right landlord without scanning every tenant on
 * the platform. Each outgoing SMS records which account and tenant last messaged
 * that number, so a reply goes back to whoever wrote to them. Server-only
 * collection: firestore.rules has no rule for it.
 */
const SMS_CONTACTS = 'sms_contacts';

/**
 * Routing records (sms_contacts, sms_messages) are deleted by a TTL policy on
 * `expireAt`. Section 51 of the Data Protection Act keeps personal data for at
 * least a year after its purpose ends, so they last 400 days from the last SMS.
 */
const ROUTING_RETENTION_DAYS = 400;

export function routingExpiry(now = Date.now()): Date {
  return new Date(now + ROUTING_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

function contactId(key: string): string {
  return key.replace(/^\+/, '');
}

/** Records the latest landlord to text this number. Never throws. */
export async function recordSmsContact(db: Firestore, phone: unknown, uid: string, tenantId: string): Promise<void> {
  const key = phoneKey(phone);
  if (!key || !uid || !tenantId) return;
  try {
    await db
      .collection(SMS_CONTACTS)
      .doc(contactId(key))
      .set({ uid, tenantId, at: new Date().toISOString(), expireAt: routingExpiry() });
  } catch (error) {
    console.error('[SMS] Could not record the contact for replies:', error);
  }
}

/**
 * Finds the landlord and tenant an incoming SMS belongs to. First the account
 * that last texted the number (one read); otherwise a tenant whose stored number
 * matches exactly, but only when exactly one account has it, so a reply is never
 * delivered into the wrong landlord's records.
 */
export async function findSmsSender(db: Firestore, from: unknown): Promise<{ uid: string; tenant: Tenant } | null> {
  const key = phoneKey(from);
  if (!key) return null;

  const contact = (await db.collection(SMS_CONTACTS).doc(contactId(key)).get()).data();
  if (contact?.uid && contact?.tenantId) {
    const tenant = await db.collection('users').doc(contact.uid).collection('tenants').doc(contact.tenantId).get();
    if (tenant.exists && phoneKey(tenant.data()?.phone) === key) {
      return { uid: contact.uid, tenant: { ...(tenant.data() as Tenant), id: tenant.id } };
    }
  }

  // Needs the collection-group index on tenants.phone in firestore.indexes.json.
  // Without it the query fails, and the message is logged as unmatched.
  try {
    const matches = await db.collectionGroup('tenants').where('phone', 'in', phoneVariants(key)).limit(2).get();
    if (matches.size !== 1) return null;
    const doc = matches.docs[0];
    const uid = doc.ref.parent.parent?.id;
    return uid ? { uid, tenant: { ...(doc.data() as Tenant), id: doc.id } } : null;
  } catch (error: any) {
    console.warn('[SMS] Could not look up an unknown sender:', error?.message);
    return null;
  }
}
