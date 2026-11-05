import { NextRequest, NextResponse } from 'next/server';
import { getUidFromRequest } from '@/lib/server-auth';
import { getBillingSummary } from '@/lib/usage';

export async function GET(req: NextRequest) {
    const uid = await getUidFromRequest(req);
    if (!uid) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });

    try {
        return NextResponse.json(await getBillingSummary(uid));
    } catch (error) {
        console.error('[Billing Summary] Failed:', error);
        return NextResponse.json({ error: 'Could not load your plan.' }, { status: 500 });
    }
}
