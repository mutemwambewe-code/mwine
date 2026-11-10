'use server';

/**
 * The contact details tenants see on every email and PDF. Each action checks
 * the caller's ID token and works only on their own account. Saving tells the
 * owner by email, as rent payment details do: a changed phone number on tenant
 * emails is a fraud risk, so a change nobody made should be noticed.
 */
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { appUrl, renderEmail } from '@/lib/email/layout';
import { escapeHtml } from '@/lib/html';
import {
  EMPTY_SAVED_CONTACT,
  LANDLORD_CONTACTS,
  checkLandlordContact,
  landlordContactLines,
  resolveLandlordContact,
  type LandlordContact,
  type SavedLandlordContact,
} from '@/lib/landlord-contact';
import { holdLimits } from '@/lib/qr/rate-limits';
import { sendEmail } from '@/lib/resend';
import { verifyIdToken } from '@/lib/server-auth';

/** Changes a day, so a hijacked session cannot rewrite them over and over unnoticed. */
const CHANGES_PER_DAY = 20;

export type LandlordContactView = {
  saved: SavedLandlordContact;
  /** What tenants see right now, with blanks filled from the account. */
  preview: LandlordContact;
  /** What each blank falls back to. */
  defaults: { name: string; phone: string; email: string };
};

type Result<T> = { ok: true; value: T } | { ok: false; message: string; field?: string };

async function view(uid: string): Promise<LandlordContactView> {
  const db = getAdminDb();
  const [savedSnap, profileSnap, account] = await Promise.all([
    db.collection(LANDLORD_CONTACTS).doc(uid).get(),
    db.collection('users').doc(uid).get(),
    getAdminAuth().getUser(uid).catch(() => null),
  ]);
  const profile = profileSnap.data() ?? {};
  const check = checkLandlordContact(savedSnap.data());
  const saved = check.ok ? check.value : EMPTY_SAVED_CONTACT;
  const defaults = {
    name: (typeof profile.name === 'string' && profile.name.trim()) || account?.displayName || 'Your landlord',
    phone: typeof profile.phone === 'string' ? profile.phone : '',
    email: account?.emailVerified && account.email ? account.email : '',
  };
  return { saved, defaults, preview: resolveLandlordContact(saved, defaults) };
}

export async function getLandlordContact(idToken: string): Promise<Result<LandlordContactView>> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, message: 'Please sign in again.' };
  try {
    return { ok: true, value: await view(decoded.uid) };
  } catch (error) {
    console.error('[Contact] Could not load:', (error as { code?: unknown })?.code ?? 'unknown');
    return { ok: false, message: 'We could not load your contact details.' };
  }
}

export async function saveLandlordContact(idToken: string, input: unknown): Promise<Result<LandlordContactView>> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, message: 'Please sign in again.' };
  const check = checkLandlordContact(input);
  if (!check.ok) return { ok: false, message: check.message, field: check.field };

  const db = getAdminDb();
  const uid = decoded.uid;
  try {
    const allowed = await db.runTransaction(async (tx) => {
      const limits = await holdLimits(db, tx, [{ name: 'landlord-contact', subject: uid, window: 'day', max: CHANGES_PER_DAY }], new Date());
      if (limits.exceeded) return false;
      limits.take();
      tx.set(db.collection(LANDLORD_CONTACTS).doc(uid), { ...check.value, updatedAt: new Date().toISOString() });
      return true;
    });
    if (!allowed) return { ok: false, message: 'You have changed these details many times today. Please try again tomorrow.' };

    const result = await view(uid);
    await notifyOwner(uid, result.preview);
    return { ok: true, value: result };
  } catch (error) {
    console.error('[Contact] Could not save:', (error as { code?: unknown })?.code ?? 'unknown');
    return { ok: false, message: 'Your details were not saved. Please try again.' };
  }
}

/** Tells the owner their tenant-facing details changed. Best effort: a failed email never undoes the save. */
async function notifyOwner(uid: string, contact: LandlordContact) {
  try {
    const account = await getAdminAuth().getUser(uid);
    if (!account.emailVerified || !account.email) return;
    const lines = [contact.name, ...landlordContactLines(contact)].map((line) => `<li>${escapeHtml(line)}</li>`).join('');
    await sendEmail({
      to: [account.email],
      subject: 'Your contact details for tenants were changed',
      html: renderEmail({
        eyebrow: 'Account security',
        heading: 'Your contact details for tenants were changed',
        bodyHtml: `<p style="margin:0 0 12px 0;">Tenants now see these details on every email and document from you:</p><ul style="margin:0 0 16px 0;padding-left:18px;line-height:1.7;">${lines}</ul><p style="margin:0;">If you did not make this change, change your password and check your contact details straight away.</p>`,
        action: { label: 'Review your details', href: `${appUrl()}/settings?tab=payments` },
      }),
    });
  } catch (error) {
    console.error('[Contact] Change notice not sent:', (error as { code?: unknown })?.code ?? 'unknown');
  }
}
