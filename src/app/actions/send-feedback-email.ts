'use server';

import { escapeHtml } from '@/lib/html';
import { sendResendEmailWithFallback } from '@/lib/resend';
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

  const emailBody = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: sans-serif; padding: 20px; color: #333; }
        .box { background: #f8fafc; padding: 20px; border-radius: 8px; border: 1px solid #e2e8f0; }
        .label { font-weight: bold; color: #64748b; font-size: 12px; text-transform: uppercase; }
        .content { font-size: 15px; margin-top: 10px; white-space: pre-wrap; }
      </style>
    </head>
    <body>
      <div class="box">
        <h2>New Assetta App Feedback</h2>
        <p><span class="label">User Name:</span> ${escapeHtml(userName || 'N/A')}</p>
        <p><span class="label">User Email:</span> ${escapeHtml(userEmail || 'N/A')}</p>
        <hr style="border:0; border-top: 1px solid #e2e8f0; margin: 15px 0;" />
        <p class="label">Feedback Content:</p>
        <div class="content">${escapeHtml(feedback)}</div>
      </div>
    </body>
    </html>
  `;

  const res = await sendResendEmailWithFallback({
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
