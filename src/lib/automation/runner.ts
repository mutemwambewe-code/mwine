// Server-only. Runs once a day from /api/cron/automations.

import type { Firestore } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { escapeHtml } from '@/lib/html';
import { renderEmail } from '@/lib/email/layout';
import { getLandlordIdentity } from '@/lib/documents/store';
import { lusakaToday } from '@/lib/rent';
import { sendEmail } from '@/lib/resend';
import { hasActiveAccess } from '@/lib/subscription-access';
import { tenantInProperty } from '@/lib/units';
import type { Property, Tenant, UserProfile, UtilityBill } from '@/lib/types';
import { collectReceipts, monthlyTaxForYear } from '@/lib/zra/rental-tax';
import { deliverToTenant } from './deliver';
import { attentionSummary, planTenantMessages, type AttentionSummary } from './planner';
import { composeMessage, formatAmount, formatLongDate, KIND_LABELS, sanitizeAutomationSettings, ymd, type AutomationKind, type AutomationSettings } from './settings';
import { AUTOMATION_SETTINGS, claimSend } from './store';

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
    /** True when the run stopped at its deadline. The next run carries on. */
    unfinished: boolean;
};

/**
 * Accounts handled at once, and messages at once within an account. Kept small:
 * sends within an account share one usage record, and email has a provider rate
 * limit (sendEmail retries when it is hit).
 */
const ACCOUNT_CONCURRENCY = 3;
const MESSAGE_CONCURRENCY = 3;

/** Runs `task` over `items`, at most `limit` at a time, in order of starting. */
async function forEachLimited<T>(items: T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
    let next = 0;
    const worker = async () => {
        while (next < items.length) {
            const item = items[next++];
            await task(item);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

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

    const sections = [
        section('Sent for you today', sentRows),
        section('Needs your attention', problems),
        section('Rental tax', taxRows),
        section('Tenants in arrears', overdueRows),
        section('Leases ending in the next 30 days', leaseRows),
        section('Utility bills due', billRows),
    ].join('');

    return renderEmail({
        eyebrow: 'Daily briefing',
        heading: 'Your Mwine briefing',
        subheading: formatLongDate(today),
        bodyHtml: `${sections}<div style="height:20px;line-height:20px;font-size:0;">&nbsp;</div>`,
        action: { label: 'Open Mwine', href: `${appUrl()}/dashboard` },
        footerHtml: `You receive this because the owner briefing is on. <a href="${appUrl()}/automations" style="color:#00144A;">Change your automations</a>.`,
    });
}

async function runForAccount(
    db: Firestore,
    uid: string,
    settings: AutomationSettings,
    today: Date,
    deadline: number
): Promise<AccountResult | 'no-access'> {
    const userRef = db.collection('users').doc(uid);
    const user = (await userRef.get()).data() as UserProfile | undefined;
    if (!user || !hasActiveAccess(user)) return 'no-access';

    const [tenantSnapshot, propertySnapshot, billSnapshot, sender] = await Promise.all([
        userRef.collection('tenants').get(),
        userRef.collection('properties').get(),
        userRef.collection('utilitybills').get(),
        getLandlordIdentity(db, uid),
    ]);
    // The landlord's verified address, read once with their name.
    const ownerEmail = sender.replyTo;
    const tenants = tenantSnapshot.docs.map((doc) => ({ ...(doc.data() as Tenant), id: doc.id }));
    const properties = propertySnapshot.docs.map((doc) => ({ ...(doc.data() as Property), id: doc.id }));
    const result: AccountResult = { sent: [], limited: 0, failed: 0, briefing: false, unfinished: false };

    const due = tenants.flatMap((tenant) => {
        const property = properties.find((p) => tenantInProperty(tenant, p));
        return planTenantMessages(tenant, settings, today, property).map((message) => ({ tenant, message }));
    });

    await forEachLimited(due, MESSAGE_CONCURRENCY, async ({ tenant, message }) => {
        // Never start a message the function might not live to finish: its claim
        // would stay at 'sending' and the message would never be retried.
        if (Date.now() > deadline) {
            result.unfinished = true;
            return;
        }

        const claim = await claimSend(db, uid, tenant.id, message.key);
        if (!claim) return;

        const outcomes = await deliverToTenant({
            db,
            uid,
            tenant,
            kind: message.kind,
            text: composeMessage(settings, message.kind, message.values),
            channels: settings.channels,
            replyTo: ownerEmail,
            automationKey: `${tenant.id}|${message.key}`,
            sender,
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
    });

    // The briefing waits until every message for the day has been handled.
    if (settings.ownerDigest.enabled && ownerEmail && !result.unfinished && Date.now() <= deadline) {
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
                        ? `Mwine sent ${result.sent.length} message${result.sent.length === 1 ? '' : 's'} for you today`
                        : hadActivity
                          ? 'Some of your automated messages need attention'
                          : `Your Mwine briefing for ${formatLongDate(today)}`,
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

    const deadline = started + budgetMs;

    await forEachLimited(accounts.docs, ACCOUNT_CONCURRENCY, async (account) => {
        if (Date.now() > deadline) {
            summary.unfinished++;
            return;
        }

        try {
            const result = await runForAccount(db, account.id, sanitizeAutomationSettings(account.data()), today, deadline);
            if (result === 'no-access') {
                summary.skippedNoAccess++;
                return;
            }
            summary.processed++;
            if (result.unfinished) summary.unfinished++;
            summary.messagesSent += result.sent.length;
            summary.limited += result.limited;
            summary.failed += result.failed;
            if (result.briefing) summary.briefings++;
        } catch (error) {
            summary.errors++;
            console.error(`[Automations] Run failed for one account:`, error);
        }
    });

    return summary;
}
