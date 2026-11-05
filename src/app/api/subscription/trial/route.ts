import { NextRequest, NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { TRIAL_DAYS } from '@/lib/pricing';
import { getUidFromRequest } from '@/lib/server-auth';

/**
 * Starts the free trial. Firestore rules stop the browser from granting itself
 * access, so this runs on the server. The grant is recorded in a collection only
 * the server can reach, which limits each account to one trial. Trials are only
 * for verified email addresses, which this reads fresh rather than from the token.
 */
export async function POST(req: NextRequest) {
    const uid = await getUidFromRequest(req);
    if (!uid) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });

    const db = getAdminDb();
    const userRef = db.collection('users').doc(uid);
    const grantRef = db.collection('trial_grants').doc(uid);

    try {
        if (!(await getAdminAuth().getUser(uid)).emailVerified) {
            return NextResponse.json({ error: 'Please verify your email address first.' }, { status: 403 });
        }

        const trialEndDate = await db.runTransaction(async (tx) => {
            const [user, grant] = await Promise.all([tx.get(userRef), tx.get(grantRef)]);
            const profile = user.data();

            if (!user.exists || grant.exists) return null;
            if (profile?.subscription_status !== 'INACTIVE' || profile?.current_period_end) return null;

            const now = new Date();
            const end = new Date(now);
            end.setDate(end.getDate() + TRIAL_DAYS);

            tx.set(grantRef, { grantedAt: now.toISOString() });
            tx.set(
                userRef,
                {
                    subscription_status: 'TRIAL',
                    subscriptionStatus: 'TRIAL',
                    trial_start_date: now.toISOString(),
                    trial_end_date: end.toISOString(),
                    updatedAt: now.toISOString(),
                },
                { merge: true }
            );
            return end.toISOString();
        });

        if (!trialEndDate) {
            return NextResponse.json({ error: 'This account cannot start a free trial.' }, { status: 409 });
        }
        return NextResponse.json({ trialEndDate });
    } catch (error) {
        console.error('[Trial] Failed to start trial:', error);
        return NextResponse.json({ error: 'Could not start your free trial.' }, { status: 500 });
    }
}
