import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { findUserByPhoneNumber, addIncomingMessageToLog, getAdminDb } from '@/lib/firebase-admin';
import { findSmsLookup } from '@/lib/automation/deliver';
import { secretsMatch } from '@/lib/server-auth';

// The main handler for POST requests from Africa's Talking
export async function POST(req: NextRequest) {
  // Africa's Talking does not sign its callbacks, so the callback URL carries a shared secret.
  if (!secretsMatch(req.nextUrl.searchParams.get('token'), process.env.AFRICASTALKING_WEBHOOK_TOKEN)) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  try {
    const db = getAdminDb();
    const formData = await req.formData();
    const body = Object.fromEntries(formData.entries());

    // Check if it's an incoming message
    if (body.from && body.text) {
      const { from, text, date, id } = body as { from: string; text: string; date: string; id: string };

      const user = await findUserByPhoneNumber(db, from);

      if (user) {
        await addIncomingMessageToLog(db, user.uid, user.tenant, text, date, id);
        revalidatePath(`/communication`);
        revalidatePath(`/tenants/${user.tenant.id}`);
      } else {
        console.warn('[Webhook] Received message from an unknown number');
      }
    }
    // Check if it's a delivery report
    else if (body.id && body.status) {
      const { id, status, failureReason } = body as { id: string; status: string; failureReason?: string };
      const finalStatus = status === 'Failed' && failureReason ? `Failed: ${failureReason}` : status;

      // Every send records which account and log its provider message id belongs to.
      const lookup = await findSmsLookup(db, String(id));
      if (lookup) {
        await db
          .collection('users')
          .doc(lookup.uid)
          .collection('messagelogs')
          .doc(lookup.logId)
          .update({ status: finalStatus, providerId: String(id) })
          .catch((error) => console.warn('[Webhook] Could not update a delivery status:', error?.message));
        revalidatePath('/communication');
      } else {
        console.warn('[Webhook] Delivery report for an unknown message id.');
      }
    }
    else if (body.id && !body.status) {
      console.log(`[Webhook] Received an event notification for message ID: ${body.id}. Awaiting delivery report.`);
    }
    else {
      console.warn('[Webhook] Received an unhandled request format');
    }

    // Africa's Talking expects a 200 OK response to acknowledge receipt
    return new NextResponse('OK', { status: 200 });

  } catch (error: any) {
    console.error('[Webhook] Error processing request:', error);
    return new NextResponse('Internal Error', { status: 500 });
  }
}
