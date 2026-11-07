// Server-only. Runs once a day from /api/cron/automations.

import type { Firestore } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { escapeHtml } from '@/lib/html';
import { lusakaToday } from '@/lib/rent';
import { sendEmail } from '@/lib/resend';
import { hasActiveAccess } from '@/lib/subscription-access';
import type { Property, Tenant, UserProfile, UtilityBill } from '@/lib/types';
import { collectReceipts, monthlyTaxForYear } from '@/lib/zra/rental-tax';
import { deliverToTenant } from './deliver';
import { attentionSummary, planTenantMessages, type AttentionSummary } from './planner';
import { composeMessage, formatAmount, formatLongDate, KIND_LABELS, sanitizeAutomationSettings, ymd, type AutomationKind, type AutomationSettings } from './settings';
import { AUTOMATION_SETTINGS, claimSend, verifiedOwnerEmail } from './store';

export type RunSummary = {
    accounts: number;
    processed: number;
    skippedNoAccess: number;
    messagesSent: number;
    limited: number;
    failed: number;
    briefings: number;
    unfinished: number;
    errors: number;
};

type AccountResult = {
    sent: { tenantName: string; kind: AutomationKind }[];
    limited: number;
    failed: number;
    briefing: boolean;
};

type TaxDue = { period: string; label: string; amount: number; dueDate: Date };

function appUrl(): string {
    return (process.env.NEXT_PUBLIC_APP_URL || 'https://assetta.site').replace(/\/$/, '');
}

/** Last month's rental tax, while it is still due and not yet recorded as filed. */
async function outstandingTax(db: Firestore, uid: string, user: UserProfile, tenants: Tenant[], properties: Property[], today: Date): Promise<TaxDue | null> {
    if (today.getDate() > 14) return null;

    const month = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const period = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
    const tax = monthlyTaxForYear(collectReceipts(tenants, properties), month.getFullYear(), Boolean(user.vat_registered)).find(
        (entry) => entry.period === period
    );
    const amount = (tax?.tax ?? 0) + (tax?.vat ?? 0);
    if (!tax || amount <= 0) return null;

    const filed = await db.collection('users').doc(uid).collection('tax_returns').where('period', '==', period).limit(1).get();
    if (!filed.empty) return null;

    const label = month.toLocaleString('en-US', { month: 'long', year: 'numeric' });
    return { period, label, amount, dueDate: tax.dueDate };
}

function section(title: string, rows: string[]): string {
    if (rows.length === 0) return '';
    return `<h2 style="font-size:15px;margin:24px 0 8px 0;color:#00144A;">${escapeHtml(title)}</h2>
<ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.7;">${rows.map((row) => `<li>${row}</li>`).join('')}</ul>`;
}

export function briefingEmailHtml(input: {
    today: Date;
    result: AccountResult;
    attention: AttentionSummary;
    tax: TaxDue | null;
}): string {
    const { today, result, attention, tax } = input;
    const limit = <T,>(items: T[], max: number) => items.slice(0, max);

    const sentRows = limit(result.sent, 20).map((item) => `${escapeHtml(item.tenantName)}: ${escapeHtml(KIND_LABELS[item.kind].toLowerCase())}`);
    if (result.sent.length > 20) sentRows.push(`and ${result.sent.length - 20} more`);

    const problems: string[] = [];
    if (result.limited > 0) problems.push(`${result.limited} message(s) were held back because this month's SMS or email allowance is used up. <a href="${appUrl()}/billing">Add more on the Billing page</a>.`);
    if (result.failed > 0) problems.push(`${result.failed} message(s) could not be delivered. Check the phone numbers in <a href="${appUrl()}/communication?tab=logs">Message Logs</a>.`);

    const overdueRows = limit(attention.overdue, 10).map(
        (item) => `${escapeHtml(item.name)}, ${escapeHtml(item.property)} Unit ${escapeHtml(item.unit)}: K${formatAmount(item.amount)} since ${formatLongDate(item.since)}`
    );
    if (attention.overdue.length > 10) overdueRows.push(`and ${attention.overdue.length - 10} more`);

    const leaseRows = limit(attention.leasesEnding, 10).map(
        (item) => `${escapeHtml(item.name)}, ${escapeHtml(item.property)} Unit ${escapeHtml(item.unit)}: ends ${formatLongDate(item.endDate)}`
    );
    const billRows = limit(attention.billsDue, 10).map(
        (bill) => `${escapeHtml(bill.type)} at ${escapeHtml(bill.property)}: K${formatAmount(bill.amount)} ${bill.overdue ? 'was due' : 'due'} ${formatLongDate(bill.dueDate)}`
    );
    const taxRows = tax
        ? [`K${formatAmount(tax.amount)} for ${escapeHtml(tax.label)} is due by ${formatLongDate(tax.dueDate)}. <a href="${appUrl()}/tax">Open the Tax page</a> to prepare and record your return.`]
        : [];

    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:#00144A;color:#ffffff;padding:24px;">
      <div style="font-size:20px;font-weight:700;">Your Assetta briefing</div>
      <div style="color:#cbd5e1;font-size:14px;margin-top:4px;">${formatLongDate(today)}</div>
    </div>
    <div style="padding:8px 24px 24px 24px;">
      ${section('Sent for you today', sentRows)}
      ${section('Needs your attention', problems)}
      ${section('Rental tax', taxRows)}
      ${section('Tenants in arrears', overdueRows)}
      ${section('Leases ending in the next 30 days', leaseRows)}
      ${section('Utility bills due', billRows)}
      <p style="margin:28px 0 0 0;"><a href="${appUrl()}/dashboard" style="background:#F97420;color:#00144A;font-weight:700;text-decoration:none;padding:10px 18px;border-radius:8px;display:inline-block;">Open Assetta</a></p>
    </div>
    <div style="padding:16px 24px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
      You receive this because the owner briefing is on. <a href="${appUrl()}/automations">Change your automations</a>.
    </div>
  </div>
</body></html>`;
}

async function runForAccount(db: Firestore, uid: string, settings: AutomationSettings, today: Date): Promise<AccountResult | 'no-access'> {
    const userRef = db.collection('users').doc(uid);
    const user = (await userRef.get()).data() as UserProfile | undefined;
    if (!user || !hasActiveAccess(user)) return 'no-access';

    const [tenantSnapshot, propertySnapshot, billSnapshot, ownerEmail] = await Promise.all([
        userRef.collection('tenants').get(),
        userRef.collection('properties').get(),
        userRef.collection('utilitybills').get(),
        verifiedOwnerEmail(uid),
    ]);
    const tenants = tenantSnapshot.docs.map((doc) => ({ ...(doc.data() as Tenant), id: doc.id }));
    const result: AccountResult = { sent: [], limited: 0, failed: 0, briefing: false };

    for (const tenant of tenants) {
        for (const message of planTenantMessages(tenant, settings, today)) {
            const claim = await claimSend(db, uid, tenant.id, message.key);
            if (!claim) continue;

            const outcomes = await deliverToTenant({
                db,
                uid,
                tenant,
                kind: message.kind,
                text: composeMessage(settings, message.kind, message.values),
                channels: settings.channels,
                replyTo: ownerEmail,
                automationKey: `${tenant.id}|${message.key}`,
            });

            if (outcomes.some((outcome) => outcome.sent)) {
                await claim.update({ status: 'sent', channels: outcomes.filter((o) => o.sent).map((o) => o.channel), sentAt: new Date().toISOString() });
                result.sent.push({ tenantName: tenant.name, kind: message.kind });
            } else {
                // Nothing went out, so free the claim and try again tomorrow if still relevant.
                await claim.delete();
                if (outcomes.some((outcome) => outcome.limited)) result.limited++;
                else if (outcomes.length > 0) result.failed++;
            }
        }
    }

    if (settings.ownerDigest.enabled && ownerEmail) {
        const properties = propertySnapshot.docs.map((doc) => ({ ...(doc.data() as Property), id: doc.id }));
        const bills = billSnapshot.docs.map((doc) => ({ ...(doc.data() as UtilityBill), id: doc.id }));
        const attention = attentionSummary(tenants, bills, today);
        const tax = await outstandingTax(db, uid, user, tenants, properties, today);

        const hadActivity = result.sent.length > 0 || result.limited > 0 || result.failed > 0;
        const isMonday = today.getDay() === 1;
        const taxNudge = tax !== null && (today.getDate() === 7 || today.getDate() === 13);
        const hasNews = hadActivity || taxNudge || (isMonday && (attention.overdue.length + attention.leasesEnding.length + attention.billsDue.length > 0 || tax !== null));

        if (hasNews && (await claimSend(db, uid, 'owner', `briefing:${ymd(today)}`))) {
            const response = await sendEmail({
                to: [ownerEmail],
                subject:
                    result.sent.length > 0
                        ? `Assetta sent ${result.sent.length} message${result.sent.length === 1 ? '' : 's'} for you today`
                        : hadActivity
                          ? 'Some of your automated messages need attention'
                          : `Your Assetta briefing for ${formatLongDate(today)}`,
                html: briefingEmailHtml({ today, result, attention, tax }),
            });
            result.briefing = response.success;
        }
    }

    return result;
}

/**
 * Sends every message that is due today, for every account with an automation
 * switched on. Safe to run more than once a day: each message is claimed first.
 */
export async function runDailyAutomations(now = new Date(), budgetMs = 240_000): Promise<RunSummary> {
    const started = Date.now();
    const db = getAdminDb();
    const today = lusakaToday(now);
    const accounts = await db.collection(AUTOMATION_SETTINGS).where('active', '==', true).get();

    const summary: RunSummary = {
        accounts: accounts.size,
        processed: 0,
        skippedNoAccess: 0,
        messagesSent: 0,
        limited: 0,
        failed: 0,
        briefings: 0,
        unfinished: 0,
        errors: 0,
    };

    for (const account of accounts.docs) {
        if (Date.now() - started > budgetMs) {
            summary.unfinished++;
            continue;
        }

        try {
            const result = await runForAccount(db, account.id, sanitizeAutomationSettings(account.data()), today);
            if (result === 'no-access') {
                summary.skippedNoAccess++;
                continue;
            }
            summary.processed++;
            summary.messagesSent += result.sent.length;
            summary.limited += result.limited;
            summary.failed += result.failed;
            if (result.briefing) summary.briefings++;
        } catch (error) {
            summary.errors++;
            console.error(`[Automations] Run failed for one account:`, error);
        }
    }

    return summary;
}
