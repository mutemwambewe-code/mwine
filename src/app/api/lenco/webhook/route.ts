import { NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getLencoWebhookKeys, isValidLencoSignature } from '@/lib/lenco';
import { activateSubscriptionForPayment } from '@/lib/subscription-activation';

export async function POST(req: NextRequest) {
    try {
        const rawBody = await req.text();
        const signature = req.headers.get('x-lenco-signature');
        const signingKeys = getLencoWebhookKeys({
            LENCO_WEBHOOK_SIGNATURE_KEY: process.env.LENCO_WEBHOOK_SIGNATURE_KEY,
            LENCO_SECRET_KEY: process.env.LENCO_SECRET_KEY,
        });

        if (signingKeys.length === 0) {
            console.error('[Webhook] No Lenco signing key is configured');
            return new Response('Configuration Error', { status: 500 });
        }

        // 1. Verify Signature
        if (!isValidLencoSignature(rawBody, signature, signingKeys)) {
            console.warn('[Webhook] Invalid signature');
            return new Response('Invalid Signature', { status: 401 });
        }

        const body = JSON.parse(rawBody);
        console.log('[Webhook] Received valid event:', body.event, body.data?.reference);

        const event = body.event;
        const data = body.data;
        const reference = data.reference;

        if (!reference) return new Response('No reference', { status: 400 });

        const adminDb = getAdminDb();
        const paymentDocRef = adminDb.collection('payments').doc(reference);
        const paymentDoc = await paymentDocRef.get();

        if (!paymentDoc.exists) {
            console.warn(`[Webhook] Payment record for ref ${reference} not found`);
            return new Response('Record not found', { status: 200 }); // Still return 200 to acknowledge receipt
        }

        // 2. Handle Event
        if (event === 'collection.successful') {
            const outcome = await activateSubscriptionForPayment(adminDb, reference, {
                amount: data.amount,
                currency: data.currency,
                providerId: data.id,
            });
            console.log(`[Webhook] Payment ${reference}: ${outcome}`);
        } else if (event === 'collection.failed') {
            // Events can arrive out of order: never mark a paid payment as failed.
            const existing = paymentDoc.data();
            if (existing?.activatedAt || existing?.status === 'successful') {
                return new Response('OK', { status: 200 });
            }
            await paymentDocRef.update({
                status: 'failed',
                error: data.reasonForFailure || 'Payment failed',
                updatedAt: new Date().toISOString()
            });
        }

        return new Response('OK', { status: 200 });
    } catch (error: any) {
        console.error('[Webhook] Error:', error);
        return new Response('Internal Error', { status: 500 });
    }
}
