'use server';

import { escapeHtml } from '@/lib/html';
import { EMAIL_COLORS, emailParagraphs, renderEmail } from '@/lib/email/layout';
import { sendEmail } from '@/lib/resend';
import { verifyIdToken } from '@/lib/server-auth';

const MAX_FEEDBACK_LENGTH = 5000;

export async function sendFeedbackEmail(
  idToken: string,
  feedback: string
): Promise<{ success: boolean; message: string; resendConfigured?: boolean }> {
  const user = await verifyIdToken(idToken);
  if (!user) {
    return { success: false, message: 'Please sign in again to send feedback.' };
  }

  if (typeof feedback !== 'string' || !feedback.trim() || feedback.length > MAX_FEEDBACK_LENGTH) {
    return { success: false, message: `Feedback must be between 1 and ${MAX_FEEDBACK_LENGTH} characters.` };
  }

  // Taken from the verified token, so the sender cannot be impersonated.
  const userName = (user.name as string | undefined) || '';
  const userEmail = user.email || '';

  const toEmail = 'feedback@assetaproptech.com';
  const subject = `App Feedback from ${userName || userEmail || 'User'}`;

  const emailBody = renderEmail({
    eyebrow: 'Product feedback',
    heading: 'New feedback from a customer',
    bodyHtml: `<p style="margin:0 0 6px 0;"><strong>Name:</strong> ${escapeHtml(userName || 'Not given')}</p>
<p style="margin:0 0 18px 0;"><strong>Email:</strong> ${escapeHtml(userEmail || 'Not given')}</p>
<div style="background:${EMAIL_COLORS.panel};border:1px solid ${EMAIL_COLORS.line};border-radius:12px;padding:16px 18px;">${emailParagraphs(feedback)}</div>`,
  });

  const res = await sendEmail({
    to: [toEmail],
    subject,
    html: emailBody,
  });

  return {
    success: res.success,
    message: res.message,
    resendConfigured: res.resendConfigured,
  };
}
