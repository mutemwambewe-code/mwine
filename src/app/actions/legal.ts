'use server';

import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb, isAdminConfigured } from '@/lib/firebase-admin';
import { verifyIdToken } from '@/lib/server-auth';
import { sendEmail } from '@/lib/resend';
import { escapeHtml } from '@/lib/html';
import { appUrl, renderEmail } from '@/lib/email/layout';
import { COMPANY, LEGAL_VERSION } from '@/lib/legal/company';
import type { LegalConsent } from '@/lib/types';

export type LegalActionResult = { ok: true } | { ok: false; message: string };

/**
 * Records that the signed-in account holder accepted the current Terms of
 * Service and Privacy Policy, including consent to storage outside Zambia.
 * The server writes it with its own clock, and the rules stop the browser
 * changing it, so the record can prove consent (Data Protection Act, s15(4)).
 */
export async function acceptLegalTerms(idToken: string, source: unknown): Promise<LegalActionResult> {
  if (!isAdminConfigured()) {
    console.error('[Legal] FIREBASE_SERVICE_ACCOUNT_KEY is missing on the server.');
    return {
      ok: false,
      message:
        process.env.NODE_ENV === 'development'
          ? 'Local server setup needed: add FIREBASE_SERVICE_ACCOUNT_KEY to .env.local so Mwine can verify your session and save consent.'
          : 'Server configuration error. Please try again shortly.',
    };
  }
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, message: 'Please sign in again.' };

  const consent: LegalConsent = {
    version: LEGAL_VERSION,
    acceptedAt: new Date().toISOString(),
    transferConsent: true,
    source: source === 'signup' ? 'signup' : 'prompt',
  };

  try {
    await getAdminDb()
      .collection('users')
      .doc(decoded.uid)
      .set({ legal_consent: consent, legal_consent_history: FieldValue.arrayUnion(consent) }, { merge: true });
    return { ok: true };
  } catch (error) {
    console.error('[Legal] Could not record consent:', error);
    return { ok: false, message: 'We could not save your acceptance. Please try again.' };
  }
}

/**
 * Records an account holder's request to erase their account (Data Protection
 * Act, s60) and tells both the owner of Mwine, who carries it out, and the
 * account holder. Asking twice changes nothing and sends nothing new.
 */
export async function requestAccountDeletion(idToken: string, confirmation: unknown): Promise<LegalActionResult> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, message: 'Please sign in again.' };
  if (confirmation !== 'DELETE') return { ok: false, message: 'Type DELETE to confirm.' };

  const db = getAdminDb();
  const profileRef = db.collection('users').doc(decoded.uid);

  let alreadyRequested = false;
  const requestedAt = new Date().toISOString();
  try {
    await db.runTransaction(async (tx) => {
      const current = (await tx.get(profileRef)).data();
      if (current?.deletion_requested_at) {
        alreadyRequested = true;
        return;
      }
      tx.set(profileRef, { deletion_requested_at: requestedAt }, { merge: true });
    });
  } catch (error) {
    console.error('[Legal] Could not record a deletion request:', error);
    return { ok: false, message: 'We could not record your request. Please try again.' };
  }
  if (alreadyRequested) return { ok: true };

  // The address on the account itself, never one the caller supplied.
  const account = await getAdminAuth()
    .getUser(decoded.uid)
    .catch(() => null);
  const accountEmail = account?.email ?? '';

  const notices = [
    sendEmail({
      to: [COMPANY.email],
      subject: 'Account deletion request',
      html: renderEmail({
        eyebrow: 'Data Protection Act, s60',
        heading: 'An account holder asked to be deleted',
        bodyHtml: `<p style="margin:0 0 12px 0;">Account ${escapeHtml(decoded.uid)} (${escapeHtml(accountEmail || 'no email')}) asked on ${escapeHtml(requestedAt)} for its account and data to be erased.</p><p style="margin:0;">Erase it within 30 days, keeping only records a law requires, such as payment records for tax, and confirm by email.</p>`,
      }),
    }),
  ];
  if (accountEmail) {
    notices.push(
      sendEmail({
        to: [accountEmail],
        subject: 'We received your request to delete your Mwine account',
        html: renderEmail({
          eyebrow: 'Your data',
          heading: 'Your deletion request is in',
          bodyHtml: `<p style="margin:0 0 12px 0;">We will delete your Mwine account and the data in it within 30 days, and email you when it is done. We keep only what a law requires us to, such as records of your payments for tax.</p><p style="margin:0;">Download anything you want to keep first, under Settings, Your data. If you did not ask for this, or change your mind, reply to this email straight away.</p>`,
          action: { label: 'Download your data', href: `${appUrl()}/settings?tab=data` },
        }),
      })
    );
  }
  const results = await Promise.allSettled(notices);
  results.forEach((result) => {
    if (result.status === 'rejected' || (result.status === 'fulfilled' && !result.value.success)) {
      console.error('[Legal] A deletion notice was not sent.');
    }
  });

  return { ok: true };
}
