
'use server';

import AfricasTalking from 'africastalking';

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

export async function sendSms(to: string | string[], message: string): Promise<{ success: boolean; message: string; response?: any }> {
  const apiKey = process.env.AFRICASTALKING_API_KEY;
  const username = process.env.AFRICASTALKING_USERNAME;
  const senderId = process.env.AFRICASTALKING_SENDER_ID;

  if (!apiKey || !username) {
    return { success: false, message: "Africa's Talking credentials (AFRICASTALKING_API_KEY and AFRICASTALKING_USERNAME) are not configured on the server." };
  }

  // A Sender ID is required for messages to be delivered in production.
  if (username !== 'sandbox' && !senderId) {
    return { success: false, message: "Africa's Talking Sender ID (AFRICASTALKING_SENDER_ID) is not configured for the live environment." };
  }

  try {
    const sms = getSmsClient();
    if (!sms) {
      return { success: false, message: "Failed to initialize Africa's Talking SMS client." };
    }

    const response = await sms.send({
      to,
      message,
      from: senderId || undefined,
    });
    console.log('SMS sent successfully:', response);
    return { success: true, message: 'SMS sent successfully!', response };
  } catch (error: any) {
    console.error('Error sending SMS:', error);
    return { success: false, message: `Failed to send SMS: ${error.toString()}` };
  }
}


    