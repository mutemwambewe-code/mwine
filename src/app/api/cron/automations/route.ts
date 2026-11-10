import { NextRequest, NextResponse } from 'next/server';
import { runDailyAutomations } from '@/lib/automation/runner';
import { defaultAlertDeps, sendHeldAlerts } from '@/lib/requests/alerts';
import { secretsMatch } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';
// 60 seconds works on every Vercel plan. Raise both numbers together on Pro.
export const maxDuration = 60;
const RUN_BUDGET_MS = 45_000;

/**
 * Called by Vercel Cron each morning, then again as a catch-up pass (see
 * vercel.json). Vercel sends `Authorization: Bearer <CRON_SECRET>`; without that
 * secret set, nothing runs. Accounts not reached in one pass are picked up by
 * the next, and messages already sent are never sent again.
 */
export async function GET(req: NextRequest) {
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!secretsMatch(token, process.env.CRON_SECRET)) {
        return new NextResponse('Unauthorized', { status: 401 });
    }

    try {
        const started = Date.now();
        const summary = await runDailyAutomations(new Date(), RUN_BUDGET_MS);
        console.log('[Automations] Daily run finished:', JSON.stringify(summary));
        // One morning summary per landlord for requests held since their last alert.
        const alerts = await sendHeldAlerts(defaultAlertDeps(), { deadline: started + 55_000 }).catch((error) => {
            console.error('[Alerts] Morning summaries failed:', error?.code ?? 'unknown');
            return null;
        });
        return NextResponse.json({ ...summary, requestAlerts: alerts });
    } catch (error) {
        console.error('[Automations] Daily run failed:', error);
        return NextResponse.json({ error: 'Automation run failed' }, { status: 500 });
    }
}
