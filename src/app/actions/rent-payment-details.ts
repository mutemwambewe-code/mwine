'use server';

import { getAdminAuth, getAdminDb, isAdminConfigured } from '@/lib/firebase-admin';
import { verifyIdToken } from '@/lib/server-auth';
import { sendEmail } from '@/lib/resend';
import { escapeHtml } from '@/lib/html';
import { EMAIL_COLORS, appUrl, renderEmail } from '@/lib/email/layout';
import {
  hasBank,
  hasMobileMoney,
  rentPaymentBlocks,
  sanitizeRentPaymentDetails,
  type RentPaymentDetails,
} from '@/lib/rent-payment-details';

export type SavePaymentDetailsResult = { ok: true; notified: boolean } | { ok: false; message: string };

/**
 * Each change sends the owner an email, so the number of changes per day is
 * capped. Without a cap, a script could change the details over and over and
 * use up the email quota that every landlord shares.
 */
const MAX_CHANGES_PER_DAY = 20;

function lusakaDay(date: Date): string {
  return date.toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });
}

function sameDetails(a: RentPaymentDetails, b: RentPaymentDetails): boolean {
  return (Object.keys(a) as (keyof RentPaymentDetails)[]).every((key) => a[key] === b[key]);
}

function detailsHtml(details: RentPaymentDetails): string {
  const blocks = rentPaymentBlocks(details);
  if (blocks.length === 0 && !details.instructions) {
    return `<p style="margin:0;color:${EMAIL_COLORS.muted};">None</p>`;
  }
  const rows = blocks
    .map(
      (block) => `<p style="margin:0 0 4px 0;font-weight:700;color:${EMAIL_COLORS.navy};">${escapeHtml(block.title)}</p>
${block.rows.map((row) => `<p style="margin:0 0 2px 0;"><span style="color:${EMAIL_COLORS.muted};">${escapeHtml(row.label)}:</span> <strong>${escapeHtml(row.value)}</strong></p>`).join('')}`
    )
    .join('<div style="height:10px;"></div>');
  const note = details.instructions
    ? `<p style="margin:10px 0 0 0;"><span style="color:${EMAIL_COLORS.muted};">Other instructions:</span> ${escapeHtml(details.instructions)}</p>`
    : '';
  return rows + note;
}

/**
 * Saves the landlord's rent payment details and emails the account owner about
 * the change. The details appear on every invoice, so a quiet change by someone
 * who got into the account could send tenants' rent elsewhere. The email makes
 * sure the owner hears about any change. Firestore rules stop the browser from
 * writing these details directly, so every change comes through here.
 */
export async function saveRentPaymentDetails(idToken: string, input: unknown): Promise<SavePaymentDetailsResult> {
  if (!isAdminConfigured()) {
    return {
      ok: false,
      message:
        process.env.NODE_ENV === 'development'
          ? 'Local server setup needed: add FIREBASE_SERVICE_ACCOUNT_KEY to .env.local to save payment details.'
          : 'Your details could not be saved right now. Please try again.',
    };
  }
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, message: 'Please sign in again.' };

  const next = sanitizeRentPaymentDetails(input);
  if ((next.mobileMoneyNetwork || next.mobileMoneyName) && !hasMobileMoney(next)) {
    return { ok: false, message: 'Enter the mobile money number tenants should pay to.' };
  }
  if ((next.bankName || next.bankAccountName || next.bankBranch) && !hasBank(next)) {
    return { ok: false, message: 'Enter the bank account number tenants should pay to.' };
  }

  const db = getAdminDb();
  const profileRef = db.collection('users').doc(decoded.uid);

  let previous: RentPaymentDetails;
  try {
    const outcome = await db.runTransaction(async (tx) => {
      const stored = (await tx.get(profileRef)).data()?.rent_payment_details;
      const before = sanitizeRentPaymentDetails(stored);
      if (sameDetails(before, next)) return { changed: false as const, before };

      const now = new Date();
      const today = lusakaDay(now);
      const sameDay = stored?.changeDay === today;
      const changesToday = sameDay && Number.isInteger(stored?.changesToday) ? stored.changesToday : 0;
      if (changesToday >= MAX_CHANGES_PER_DAY) return { changed: false as const, before, limited: true };

      tx.set(
        profileRef,
        {
          rent_payment_details: {
            ...next,
            updatedAt: now.toISOString(),
            changeDay: today,
            changesToday: changesToday + 1,
          },
        },
        { merge: true }
      );
      return { changed: true as const, before };
    });

    if ('limited' in outcome && outcome.limited) {
      return {
        ok: false,
        message: 'Your payment details have been changed many times today. For your security, please try again tomorrow.',
      };
    }
    if (!outcome.changed) return { ok: true, notified: false };
    previous = outcome.before;
  } catch (error) {
    console.error('[Payment details] Could not save:', error);
    return { ok: false, message: 'Your details could not be saved. Please try again.' };
  }

  // The address on the account itself, not one the caller could supply.
  const account = await getAdminAuth()
    .getUser(decoded.uid)
    .catch(() => null);
  if (!account?.email) return { ok: true, notified: false };

  const when = new Date().toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Lusaka',
  });

  const result = await sendEmail({
    to: [account.email],
    subject: 'Your rent payment details were changed',
    html: renderEmail({
      preheader: `The payment details on your invoices changed on ${when}.`,
      eyebrow: 'Security notice',
      heading: 'Your rent payment details were changed',
      subheading: `${when}, Lusaka time`,
      bodyHtml: `<p style="margin:0 0 18px 0;">The mobile money and bank details printed on your invoices were just changed. Every invoice you send from now on shows the new details.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${EMAIL_COLORS.panel};border:1px solid ${EMAIL_COLORS.line};border-radius:12px;">
  <tr><td style="padding:16px 18px;">
    <div style="font-size:11px;font-weight:600;letter-spacing:0.8px;text-transform:uppercase;color:${EMAIL_COLORS.muted};margin-bottom:8px;">Now</div>
    ${detailsHtml(next)}
  </td></tr>
  <tr><td style="padding:0 18px 16px 18px;">
    <div style="border-top:1px solid ${EMAIL_COLORS.line};padding-top:14px;font-size:11px;font-weight:600;letter-spacing:0.8px;text-transform:uppercase;color:${EMAIL_COLORS.muted};margin-bottom:8px;">Before</div>
    ${detailsHtml(previous)}
  </td></tr>
</table>
<p style="margin:20px 0 0 0;"><strong>If you did not make this change</strong>, reset your password straight away, then put back your correct details in Settings. Tell your tenants to pay only into accounts they recognise.</p>`,
      action: { label: 'Review payment details', href: `${appUrl()}/settings?tab=payments` },
      footerHtml: 'You receive this notice every time the payment details on your account change.',
    }),
  });

  if (!result.success) console.error('[Payment details] Change notice not sent:', result.message);
  return { ok: true, notified: result.success };
}
