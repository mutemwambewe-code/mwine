import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getAdminDb } from '@/lib/firebase-admin';
import { getUidFromRequest } from '@/lib/server-auth';
import { parsePlan, planKey, quotePlan } from '@/lib/pricing';
import { countUserUnits } from '@/lib/usage';

function generateReference(userId?: string) {
    const timestamp = Math.floor(Date.now() / 1000);
    const cleanUserId = (userId || 'unknown').replace(/[^a-zA-Z0-9]/g, '');
    return `SUB-${timestamp}-${cleanUserId}-${crypto.randomBytes(4).toString('hex')}`;
}

export async function POST(req: NextRequest) {
    try {
        const userId = await getUidFromRequest(req);
        if (!userId)
            return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });

        const adminDb = getAdminDb();
        const body = await req.json();

        // The payer types their mobile money number and network into Lenco's own
        // window, so this record holds neither.
        const selection = parsePlan(body.plan);
        if (!selection)
            return NextResponse.json({ error: 'Please choose a valid plan.' }, { status: 400 });

        // The price always comes from the server. The plan covers the units in the
        // account, or more when the landlord is paying ahead for units they are
        // about to add, but never fewer than they have.
        const plan = { ...selection, units: Math.max(1, selection.units, await countUserUnits(adminDb, userId)) };
        const amount = quotePlan(plan).amountDue;
        const selectedPlanKey = planKey(plan);

        // 1. Every attempt gets a fresh reference. Reusing one that Lenco already saw
        // (cancelled or declined on the phone) brought the old attempt back, so any
        // unfinished attempts are marked superseded. One that is later paid still
        // activates through the webhook, because activation ignores this status.
        // Equality filters only, so Firestore serves this without a composite index.
        const activeStatuses = ['initiated', 'pending', 'awaiting_user_action'];
        try {
            const active = await adminDb.collection('payments')
                .where('userId', '==', userId)
                .where('status', 'in', activeStatuses)
                .limit(20)
                .get();
            if (!active.empty) {
                const batch = adminDb.batch();
                const updatedAt = new Date().toISOString();
                active.docs.forEach((doc) => batch.update(doc.ref, { status: 'expired', updatedAt }));
                await batch.commit();
            }
        } catch (dbError: any) {
            console.error('[Initiate API] Could not supersede earlier attempts:', dbError?.message);
        }

        // 2. Always generate the reference here. Accepting one from the client
        // would let a caller overwrite an existing payment record.
        const reference = generateReference(userId);

        // 3. Log initiation intent to Firestore
        const paymentDocRef = adminDb.collection('payments').doc(reference);
        try {
            await paymentDocRef.set({
                userId,
                amount,
                plan,
                planKey: selectedPlanKey,
                currency: 'ZMW',
                status: 'initiated', // Initial State
                reference: reference,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            });
        } catch (setErr: any) {
            console.error('[Initiate API] Firestore set failed:', setErr);
            throw new Error(`Database error: ${setErr.message}`);
        }

        // 4. Return the reference to the frontend.
        // The frontend WIDGET will handle the actual getPaid() call.
        // We do NOT call Lenco's STK push API here to prevent dual prompts.

        console.log(`[Initiate API] Reference created and ready: ${reference}`);

        return NextResponse.json({
            status: 'initiated',
            message: 'Payment session created',
            reference: reference,
            amount,
            reused: false
        });

    } catch (error: any) {
        console.error('[Initiate API] Global Error:', error);

        if (error.name === 'AbortError') {
            return NextResponse.json(
                { error: 'Payment provider timeout' },
                { status: 504 }
            );
        }

        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
