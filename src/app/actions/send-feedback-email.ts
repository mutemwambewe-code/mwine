'use server';

import { sendResendEmailWithFallback, isResendConfigured } from '@/lib/resend';

interface UserInfo {
  email?: string | null;
  name?: string | null;
}

export async function sendFeedbackEmail(
  feedback: string,
  userInfo: UserInfo
): Promise<{ success: boolean; message: string; resendConfigured?: boolean }> {
  const toEmail = 'feedback@assetaproptech.com';
  const subject = `App Feedback from ${userInfo.name || userInfo.email || 'User'}`;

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
        <p><span class="label">User Name:</span> ${userInfo.name || 'N/A'}</p>
        <p><span class="label">User Email:</span> ${userInfo.email || 'N/A'}</p>
        <hr style="border:0; border-top: 1px solid #e2e8f0; margin: 15px 0;" />
        <p class="label">Feedback Content:</p>
        <div class="content">${feedback}</div>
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
