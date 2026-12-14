'use server';

import { getAdminDb } from '@/lib/firebase-admin';
import { escapeHtml } from '@/lib/html';
import { EMAIL_COLORS, emailParagraphs, renderEmail } from '@/lib/email/layout';
import { holdLimits } from '@/lib/qr/rate-limits';
import { sendEmail } from '@/lib/resend';
import { verifyIdToken } from '@/lib/server-auth';

const MAX_FEEDBACK_LENGTH = 5000;
/** Feedback emails one account can send a day, so the inbox cannot be flooded. */
const FEEDBACK_PER_DAY = 5;
const FEEDBACK_INBOX = 'mutemwa@assetta.site';

/**
 * Sends product feedback to the Mwine team. `score` is the answer to "How
 * likely are you to recommend Mwine?" (0 to 10), when the prompt asked it.
 * The sender comes from the verified token, so nobody can be impersonated.
 */
export async function sendFeedbackEmail(
  idToken: string,
  feedback: string,
  options: {
    score?: number | null;
    source?: 'prompt' | 'settings' | 'trial_checkin';
    sentiment?: 'great' | 'okay' | 'needs_work';
    trialDay?: number;
  } = {}
): Promise<{ success: boolean; message: string; resendConfigured?: boolean }> {
  const user = await verifyIdToken(idToken);
  if (!user) {
    return { success: false, message: 'Please sign in again to send feedback.' };
  }

  const text = typeof feedback === 'string' ? feedback.trim() : '';
  const score = Number.isInteger(options.score) && (options.score as number) >= 0 && (options.score as number) <= 10 ? (options.score as number) : null;
  const sentimentLabel =
    options.sentiment === 'great'
      ? 'Loving it'
      : options.sentiment === 'okay'
        ? 'Pretty good'
        : options.sentiment === 'needs_work'
          ? 'Needs work'
          : null;
  if (text.length > MAX_FEEDBACK_LENGTH || (!text && score === null && !sentimentLabel)) {
    return { success: false, message: `Feedback must be between 1 and ${MAX_FEEDBACK_LENGTH} characters.` };
  }

  const db = getAdminDb();
  const allowed = await db.runTransaction(async (tx) => {
    const limits = await holdLimits(db, tx, [{ name: 'feedback', subject: user.uid, window: 'day', max: FEEDBACK_PER_DAY }], new Date());
    if (limits.exceeded) return false;
    limits.take();
    return true;
  });
  if (!allowed) return { success: false, message: 'Thank you. You have sent a lot of feedback today, so please try again tomorrow.' };

  const userName = (user.name as string | undefined) || '';
  const userEmail = user.email || '';
  const source =
    options.source === 'trial_checkin'
      ? `Trial check-in${options.trialDay ? ` (Day ${options.trialDay})` : ''}`
      : options.source === 'prompt'
        ? 'In-app prompt'
        : 'Settings';
  const band = score === null ? null : score >= 9 ? 'Promoter' : score >= 7 ? 'Passive' : 'Detractor';

  const prefix =
    sentimentLabel !== null
      ? `[Trial${options.trialDay ? ` Day ${options.trialDay}` : ''} · ${sentimentLabel}] `
      : score !== null
        ? `[${score}/10] `
        : '';
  const subject = `${prefix}Feedback from ${userName || userEmail || 'a customer'}`;
  const emailBody = renderEmail({
    eyebrow: options.source === 'trial_checkin' ? 'Trial check-in' : 'Product feedback',
    heading: sentimentLabel
      ? `Trial check-in: ${sentimentLabel}`
      : score !== null
        ? `${score}/10 from a customer`
        : 'New feedback from a customer',
    bodyHtml: `<p style="margin:0 0 6px 0;"><strong>Name:</strong> ${escapeHtml(userName || 'Not given')}</p>
<p style="margin:0 0 6px 0;"><strong>Email:</strong> ${escapeHtml(userEmail || 'Not given')}</p>
<p style="margin:0 0 6px 0;"><strong>From:</strong> ${escapeHtml(source)}</p>
${sentimentLabel ? `<p style="margin:0 0 18px 0;"><strong>Sentiment:</strong> ${escapeHtml(sentimentLabel)}</p>` : score !== null ? `<p style="margin:0 0 18px 0;"><strong>Would recommend:</strong> ${score}/10 (${band})</p>` : '<div style="height:12px;"></div>'}
${text ? `<div style="background:${EMAIL_COLORS.panel};border:1px solid ${EMAIL_COLORS.line};border-radius:12px;padding:16px 18px;">${emailParagraphs(text)}</div>` : '<p style="margin:0;color:#64748B;">No comment added.</p>'}`,
  });

  const res = await sendEmail({
    to: [FEEDBACK_INBOX],
    subject,
    html: emailBody,
    ...(userEmail && user.email_verified ? { replyTo: userEmail } : {}),
  });

  return {
    success: res.success,
    message: res.message,
    resendConfigured: res.resendConfigured,
  };
}
