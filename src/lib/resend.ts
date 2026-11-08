import { Resend } from 'resend';

/**
 * Every email the app sends goes through this file. To change provider, replace
 * the client and the bodies of sendEmail and sendEmailBatch. Callers never touch
 * the provider directly. Build bodies with renderEmail in src/lib/email/layout.ts
 * so every email carries the brand. Firebase Auth emails are separate: they
 * follow the templates and SMTP settings in the Firebase console.
 */
let resendClient: Resend | null = null;

function getResendClient(): Resend {
  if (!resendClient) {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      throw new Error('RESEND_API_KEY environment variable is missing.');
    }
    resendClient = new Resend(apiKey);
  }
  return resendClient;
}

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim() !== '');
}

function getFromEmailAddress(): string {
  const envFrom = process.env.RESEND_FROM_EMAIL?.trim();
  return envFrom || 'Assetta <reminders@assetta.site>';
}

export interface EmailMessage {
  to: string[];
  subject: string;
  html: string;
  /** Where replies go, such as the landlord's own address. */
  replyTo?: string;
}

export interface EmailBatchResult {
  id?: string;
  error?: string;
}

const MISSING_KEY_MESSAGE = 'RESEND_API_KEY is missing in server environment variables.';

const MAX_ATTEMPTS = 3;

function isRateLimited(error: unknown): boolean {
  const e = error as { name?: string; statusCode?: number } | null;
  return e?.name === 'rate_limit_exceeded' || e?.statusCode === 429;
}

/**
 * Calls the provider, waiting and trying again when it reports its rate limit
 * (Resend allows a few requests a second per account), so a busy moment such as
 * the morning automation run does not turn into failed sends.
 */
async function withRateLimitRetry<T extends { error: unknown }>(call: () => Promise<T>): Promise<T> {
  let response = await call();
  for (let attempt = 1; attempt < MAX_ATTEMPTS && isRateLimited(response.error); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 600 * attempt + Math.random() * 400));
    response = await call();
  }
  return response;
}

export async function sendEmail(
  message: EmailMessage & { customFrom?: string }
): Promise<{ success: boolean; message: string; data?: { id: string } | null; resendConfigured: boolean }> {
  if (!isResendConfigured()) {
    return { success: false, message: MISSING_KEY_MESSAGE, resendConfigured: false };
  }

  const { customFrom, ...content } = message;
  try {
    const response = await withRateLimitRetry(() =>
      getResendClient().emails.send({
        from: customFrom || getFromEmailAddress(),
        ...content,
      })
    );

    if (response.error) {
      console.error('[Email] Send failed:', response.error.message);
      return { success: false, message: `Email error: ${response.error.message}`, resendConfigured: true };
    }

    return {
      success: true,
      message: `Email successfully sent to ${content.to.join(', ')}`,
      data: response.data,
      resendConfigured: true,
    };
  } catch (err: any) {
    console.error('[Email] Unexpected exception during send:', err);
    return {
      success: false,
      message: `Email dispatch exception: ${err?.message || 'Unknown error'}`,
      resendConfigured: true,
    };
  }
}

/** Sends messages in provider-sized batches. Results line up with `messages`. */
export async function sendEmailBatch(messages: EmailMessage[]): Promise<EmailBatchResult[]> {
  const BATCH_SIZE = 100;
  const from = getFromEmailAddress();
  const results: EmailBatchResult[] = [];

  for (let i = 0; i < messages.length; i += BATCH_SIZE) {
    const slice = messages.slice(i, i + BATCH_SIZE);
    const { data, error } = await withRateLimitRetry(() => getResendClient().batch.send(slice.map((m) => ({ from, ...m }))));

    if (error) {
      console.error('[Email] Batch send failed:', error.message);
    }
    slice.forEach((_, index) => {
      const id = data?.data?.[index]?.id;
      results.push(id ? { id } : { error: error?.message || 'Failed to obtain email dispatch ID' });
    });
  }

  return results;
}
