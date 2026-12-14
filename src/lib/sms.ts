import AfricasTalking from 'africastalking';
import { isTransientSmsOutage } from '@/lib/sms-sender-id';

// Server-only helper. Do not re-export this from a 'use server' file: anything
// exported from one becomes a publicly callable endpoint.

export type SmsResult = {
  success: boolean;
  message: string;
  response?: any;
  queued?: boolean;
  transientFailure?: boolean;
  usedFallbackSender?: boolean;
};

let smsClient: any = null;

function getSmsClient() {
  const apiKey = process.env.AFRICASTALKING_API_KEY;
  const username = process.env.AFRICASTALKING_USERNAME;

  if (!apiKey || !username) {
    return null;
  }

  if (!smsClient) {
    const africastalking = AfricasTalking({
      apiKey,
      username,
    });
    smsClient = africastalking.SMS;
  }

  return smsClient;
}

export async function sendSmsMessage(
  to: string | string[],
  message: string,
  options?: { customSenderId?: string | null }
): Promise<SmsResult> {
  const apiKey = process.env.AFRICASTALKING_API_KEY;
  const username = process.env.AFRICASTALKING_USERNAME;
  const defaultSenderId = process.env.AFRICASTALKING_SENDER_ID;

  if (!apiKey || !username) {
    return {
      success: false,
      message: "Africa's Talking credentials (AFRICASTALKING_API_KEY and AFRICASTALKING_USERNAME) are not configured on the server.",
    };
  }

  const preferredSender = options?.customSenderId?.trim() || defaultSenderId;

  // A Sender ID is required for messages to be delivered in production.
  if (username !== 'sandbox' && !preferredSender) {
    return {
      success: false,
      message: "Africa's Talking Sender ID (AFRICASTALKING_SENDER_ID) is not configured for the live environment.",
    };
  }

  const sms = getSmsClient();
  if (!sms) {
    return { success: false, message: "Failed to initialize Africa's Talking SMS client." };
  }

  const attemptSend = async (fromSender: string | undefined) => {
    const response = await sms.send({
      to,
      message,
      from: fromSender || undefined,
    });
    const recipient = response?.SMSMessageData?.Recipients?.[0];
    const accepted = recipient?.status === 'Success';
    return { response, recipient, accepted };
  };

  try {
    const first = await attemptSend(preferredSender);
    if (first.accepted) {
      return { success: true, message: 'SMS sent successfully!', response: first.response };
    }

    // If a custom sender ID is rejected by a carrier (e.g. pending MTN registration),
    // automatically fall back to the default registered sender so delivery never fails.
    const canFallback =
      Boolean(options?.customSenderId?.trim()) &&
      Boolean(defaultSenderId) &&
      options?.customSenderId?.trim() !== defaultSenderId;

    if (canFallback) {
      const fallback = await attemptSend(defaultSenderId);
      if (fallback.accepted) {
        return {
          success: true,
          usedFallbackSender: true,
          message: 'SMS sent (used default sender ID for carrier compatibility).',
          response: fallback.response,
        };
      }
    }

    const statusText = first.recipient?.status ?? first.response?.SMSMessageData?.Message ?? 'no recipient accepted';
    console.error('SMS was not accepted:', statusText);
    return {
      success: false,
      transientFailure: isTransientSmsOutage(statusText),
      message: `SMS was not sent: ${statusText}`,
      response: first.response,
    };
  } catch (error: any) {
    console.error('Error sending SMS:', error);
    return {
      success: false,
      transientFailure: isTransientSmsOutage(error?.message || error),
      message: `Failed to send SMS: ${error.toString()}`,
    };
  }
}
