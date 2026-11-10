import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getUidFromRequest } from '@/lib/server-auth';
import { activateSubscriptionForPayment } from '@/lib/subscription-activation';

export async function GET(req: NextRequest) {
    const searchParams = req.nextUrl.searchParams;
    const reference = searchParams.get('reference');

    if (!reference) {
        return NextResponse.json({ success: false, message: 'Missing reference' }, { status: 400 });
    }

    const uid = await getUidFromRequest(req);
    if (!uid) {
        return NextResponse.json({ success: false, message: 'Please sign in again.' }, { status: 401 });
    }

    const adminDb = getAdminDb();
    let ownsPayment = false;
    try {
        const paymentDocRef = adminDb.collection('payments').doc(reference);
        const paymentDoc = await paymentDocRef.get();

        const currentData = paymentDoc.data();

        // Someone else's payment is reported the same way as one that does not exist.
        if (!paymentDoc.exists || currentData?.userId !== uid) {
            return NextResponse.json({ success: false, message: 'Transaction record not found' }, { status: 404 });
        }

        ownsPayment = true;

        // Each payment activates once. Repeat calls report success but change nothing.
        if (currentData?.activatedAt) {
            return NextResponse.json({ success: true, status: 'successful', message: 'Subscription activated.' });
        }

        // verify with Lenco
        // Use secret key for server-to-server verification
        const apiKey = process.env.LENCO_SECRET_KEY;
        if (!apiKey) {
            console.error('LENCO_SECRET_KEY is not set');
            return NextResponse.json({ success: false, message: 'Server configuration error' }, { status: 500 });
        }

        const isSandbox = process.env.LENCO_IS_SANDBOX === 'true';
        const encodedReference = encodeURIComponent(reference);
        const lencoUrl = isSandbox
            ? `https://sandbox.lenco.co/access/v2/collections/status/${encodedReference}`
            : `https://api.lenco.co/access/v2/collections/status/${encodedReference}`;

        const response = await fetch(lencoUrl, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            }
        });

        const data = await response.json().catch(() => ({}));

        // Lenco has no collection under this reference: the payment window was
        // closed before any details were submitted, so there is nothing to wait for.
        if (response.status === 404) {
            return NextResponse.json({ success: false, status: 'not_started', message: 'No payment was started.' });
        }

        if (!response.ok) {
            console.error('[Verify API] Lenco fetch failed:', data);
            return NextResponse.json({ success: false, message: 'Could not reach payment provider' }, { status: 502 });
        }

        // Lenco Access V2 Statuses: 'pending', 'successful', 'failed'
        const lencoStatus = data.data?.status;
        const paymentData = data.data;

        if (lencoStatus === 'successful') {
            const outcome = await activateSubscriptionForPayment(adminDb, reference, {
                amount: paymentData.amount,
                currency: paymentData.currency,
                providerId: paymentData.id,
            });

            if (outcome === 'activated' || outcome === 'already_activated') {
                return NextResponse.json({ success: true, status: 'successful', message: 'Subscription activated.' });
            }

            if (outcome === 'underpaid') {
                return NextResponse.json({
                    success: false,
                    status: 'rejected',
                    message: 'This payment does not match the subscription price. Please contact support.'
                });
            }

            return NextResponse.json({ success: false, message: 'User ID missing in record' }, { status: 400 });
        }

        // A payment the user cancelled stays cancelled while Lenco still calls it
        // pending, so it never comes back as "waiting". Success above still activates it.
        if (currentData?.status === 'cancelled' && lencoStatus !== 'failed') {
            return NextResponse.json({ success: false, status: 'cancelled', message: 'This payment was cancelled.' });
        }

        // Mapping Lenco status to our State Machine
        let nextStatus = currentData?.status;
        if (lencoStatus === 'failed') nextStatus = 'failed';
        else if (lencoStatus === 'pending') nextStatus = 'pending';

        // Update the payment record
        await paymentDocRef.update({
            status: nextStatus,
            providerReference: paymentData?.id || null,
            ...(lencoStatus === 'failed' && paymentData?.reasonForFailure
                ? { error: String(paymentData.reasonForFailure) }
                : {}),
            updatedAt: new Date().toISOString()
        });

        return NextResponse.json({
            success: false,
            status: nextStatus,
            message: nextStatus === 'failed'
                ? 'This payment was not completed.'
                : 'Waiting for confirmation from your mobile money provider.'
        });

    } catch (error) {
        console.error('Verification error:', error);

        // Try to mark as failed if it was a verification error
        if (ownsPayment) {
            try {
                await adminDb.collection('payments').doc(reference).update({
                    status: 'failed',
                    error: (error as Error).message || 'Internal verification error',
                    updatedAt: new Date().toISOString()
                });
            } catch (e) {
                console.error('Failed to mark payment as failed:', e);
            }
        }

        return NextResponse.json({ success: false, message: 'Internal server error' }, { status: 500 });
    }
}
