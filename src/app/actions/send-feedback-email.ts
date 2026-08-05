'use server';

import { getResendClient, getFromEmailAddress, isResendConfigured } from '@/lib/resend';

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

  if (!isResendConfigured()) {
    console.warn('[Resend Feedback] RESEND_API_KEY is not configured in environment variables.');
    return {
      success: false,
      message: 'RESEND_API_KEY is missing in server environment settings.',
      resendConfigured: false,
    };
  }

  try {
    const resend = getResendClient();
    const from = getFromEmailAddress();

    const { data, error } = await resend.emails.send({
      from,
      to: [toEmail],
      subject,
      html: emailBody,
    });

    if (error) {
      console.error('[Resend Feedback] Error response from Resend API:', error);
      return {
        success: false,
        message: `Resend error: ${error.message}`,
        resendConfigured: true,
      };
    }

    return {
      success: true,
      message: 'Thank you! Your feedback has been sent successfully via Resend.',
      resendConfigured: true,
    };
  } catch (error: any) {
    console.error('[Resend Feedback] Exception:', error);
    return {
      success: false,
      message: `Failed to send feedback email: ${error?.message || 'Unknown error'}`,
      resendConfigured: isResendConfigured(),
    };
  }
}
