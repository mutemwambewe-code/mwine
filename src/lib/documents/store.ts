// Server-only. Do not import from client code or export from a 'use server' file.

import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { getAdminAuth } from '@/lib/firebase-admin';
import { appUrl } from '@/lib/email/layout';
import type { InvoiceDocument, MessageDocument } from '@/lib/pdf/documents';
import { sanitizeRentPaymentDetails, type RentPaymentDetails } from '@/lib/rent-payment-details';
import { LANDLORD_CONTACTS, resolveLandlordContact, type LandlordContact } from '@/lib/landlord-contact';

/**
 * A copy of each document Assetta emails to a tenant, so the tenant can download
 * it as a PDF from the link in the email, and it stays the same afterwards.
 *
 * Server-only collection: firestore.rules has no rule for it, so clients cannot
 * read or write it. The document ID is the 128-bit random token in the link, so
 * it cannot be guessed or listed. Nothing in the link identifies the account.
 */
export const EMAIL_DOCUMENTS = 'email_documents';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;

export type StoredDocument =
  | { uid: string; kind: 'invoice'; createdAt: string; data: InvoiceDocument }
  | { uid: string; kind: 'message'; createdAt: string; data: MessageDocument };

export function newDocumentToken(): string {
  return crypto.randomBytes(16).toString('base64url');
}

export function isDocumentToken(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}

export function documentUrl(token: string): string {
  return `${appUrl()}/documents/${token}`;
}

/** Saves documents in one batch (500 writes at most). Returns false if it failed. */
/**
 * Copies of emails are deleted by a TTL policy on `expireAt` two years after
 * they are sent: long enough for a tenant's records, and more than the year
 * section 51 of the Data Protection Act requires after their purpose ends.
 */
const DOCUMENT_RETENTION_DAYS = 730;

export async function saveDocuments(db: Firestore, documents: { token: string; record: StoredDocument }[]): Promise<boolean> {
  if (documents.length === 0) return true;
  const expireAt = new Date(Date.now() + DOCUMENT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  try {
    for (let i = 0; i < documents.length; i += 450) {
      const batch = db.batch();
      for (const { token, record } of documents.slice(i, i + 450)) {
        batch.create(db.collection(EMAIL_DOCUMENTS).doc(token), { ...record, expireAt });
      }
      await batch.commit();
    }
    return true;
  } catch (error) {
    console.error('[Documents] Could not save email documents:', error);
    return false;
  }
}

export async function loadDocument(db: Firestore, token: string): Promise<StoredDocument | null> {
  if (!isDocumentToken(token)) return null;
  const snapshot = await db.collection(EMAIL_DOCUMENTS).doc(token).get();
  const record = snapshot.data() as StoredDocument | undefined;
  return record && (record.kind === 'invoice' || record.kind === 'message') ? record : null;
}

export type LandlordIdentity = {
  name: string;
  /** The landlord's verified email, so tenant replies reach them. */
  replyTo?: string;
  payment: RentPaymentDetails;
  /** How tenants reach them, shown on every tenant email and PDF. */
  contact: LandlordContact;
};

function cleanName(value: unknown): string {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) : '';
}

/**
 * Who a tenant email comes from, read on the server so a client cannot change it.
 * Never throws: if a read fails, the email still goes out with a neutral sender
 * name and no payment details, rather than stopping a send that has already
 * reserved usage.
 */
export async function getLandlordIdentity(db: Firestore, uid: string): Promise<LandlordIdentity> {
  const [saved, profile, account] = await Promise.all([
    db
      .collection(LANDLORD_CONTACTS)
      .doc(uid)
      .get()
      .then((snapshot) => snapshot.data() ?? null)
      .catch(() => null),
    db
      .collection('users')
      .doc(uid)
      .get()
      .then((snapshot) => snapshot.data() ?? {})
      .catch((error) => {
        console.error('[Documents] Could not read the landlord profile:', error);
        return {} as Record<string, unknown>;
      }),
    getAdminAuth()
      .getUser(uid)
      .catch(() => null),
  ]);
  const name = cleanName(profile.name) || cleanName(account?.displayName) || 'Your landlord';
  const replyTo = account?.emailVerified && account.email ? account.email : undefined;
  const contact = resolveLandlordContact(saved, { name, phone: typeof profile.phone === 'string' ? profile.phone : null, email: replyTo });
  return { name: contact.name, replyTo, payment: sanitizeRentPaymentDetails(profile.rent_payment_details), contact };
}
