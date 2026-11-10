import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getUidFromRequest } from '@/lib/server-auth';

/**
 * Marks the caller's unfinished payment as cancelled, when they close the
 * payment window or start again, so the app never brings it back as "waiting".
 * Only the caller's own payment, and only one that has not succeeded, can be
 * cancelled. If the money still arrives (the phone prompt was approved after
 * all), the webhook activates it as usual: activation ignores this status.
 */
const CANCELLABLE = ['initiated', 'pending', 'awaiting_user_action'];

export async function POST(req: NextRequest) {
    const uid = await getUidFromRequest(req);
    if (!uid) return NextResponse.json({ ok: false }, { status: 401 });

    const body = await req.json().catch(() => null);
    const reference = typeof body?.reference === 'string' ? body.reference : '';
    if (!/^[A-Za-z0-9_.-]{1,120}$/.test(reference)) return NextResponse.json({ ok: false }, { status: 400 });

    const db = getAdminDb();
    const ref = db.collection('payments').doc(reference);
    try {
        const cancelled = await db.runTransaction(async (tx) => {
            const record = (await tx.get(ref)).data();
            // Someone else's payment looks the same as a missing one.
            if (!record || record.userId !== uid || record.activatedAt || !CANCELLABLE.includes(record.status)) return false;
            tx.update(ref, { status: 'cancelled', updatedAt: new Date().toISOString() });
            return true;
        });
        return NextResponse.json({ ok: cancelled });
    } catch (error) {
        console.error('[Payments] Cancel failed:', (error as { code?: unknown })?.code ?? 'unknown');
        return NextResponse.json({ ok: false }, { status: 500 });
    }
}
