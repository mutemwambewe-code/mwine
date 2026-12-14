'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { addDays, format, formatDistanceToNow, isSameDay } from 'date-fns';
import { AlertTriangle, BellRing, CalendarClock, Check, Loader2, Mail, MessageSquare, Receipt, RotateCcw, Sparkles, Sunrise } from 'lucide-react';
import { getAutomationSettings, saveAutomationSettings } from '@/app/actions/automation';
import { useMessageLog } from '@/components/communication/message-log-provider';
import { useProperties } from '@/components/properties/property-provider';
import { useTenants } from '@/components/tenants/tenant-provider';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { upcomingSchedule } from '@/lib/automation/planner';
import {
    AUTOMATION_KINDS,
    AUTOMATION_RUN_HOUR,
    composeMessage,
    DAYS_BEFORE_OPTIONS,
    DEFAULT_TEMPLATES,
    formatAmount,
    formatLongDate,
    isAnyAutomationOn,
    KIND_LABELS,
    KIND_PLACEHOLDERS,
    LEASE_NOTICE_OPTIONS,
    MAX_SIGNATURE_LENGTH,
    MAX_TEMPLATE_LENGTH,
    OVERDUE_EVERY_OPTIONS,
    OVERDUE_MAX_OPTIONS,
    recommendedSettings,
    type AutomationKind,
    type AutomationSettings,
} from '@/lib/automation/settings';
import { smsParts } from '@/lib/pricing';
import { formatUnitReference, propertyVocabulary } from '@/lib/property-vocabulary';
import { lusakaToday } from '@/lib/rent';
import { tenantInProperty } from '@/lib/units';
import { cn } from '@/lib/utils';

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <div className="min-w-0">
                <p className="text-sm font-medium">{label}</p>
                {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-2">{children}</div>
        </div>
    );
}

function NumberSelect({
    id,
    value,
    options,
    suffix,
    disabled,
    onChange,
}: {
    id: string;
    value: number;
    options: readonly number[];
    suffix: (n: number) => string;
    disabled?: boolean;
    onChange: (n: number) => void;
}) {
    return (
        <Select value={String(value)} onValueChange={(next) => onChange(Number(next))} disabled={disabled}>
            <SelectTrigger id={id} className="h-9 w-[150px]">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                {options.map((option) => (
                    <SelectItem key={option} value={String(option)}>
                        {suffix(option)}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}

function SectionCard({
    icon: Icon,
    title,
    description,
    enabled,
    onToggle,
    children,
}: {
    icon: React.ElementType;
    title: string;
    description: string;
    enabled: boolean;
    onToggle: (on: boolean) => void;
    children?: React.ReactNode;
}) {
    const switchId = `switch-${title.replace(/\s+/g, '-').toLowerCase()}`;
    return (
        <Card className={cn('transition-colors', enabled && 'border-primary/40')}>
            <CardHeader className="flex flex-row items-start gap-4 space-y-0 pb-3">
                <div className={cn('rounded-lg p-2', enabled ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}>
                    <Icon className="h-5 w-5" aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                    <CardTitle className="text-base">
                        <label htmlFor={switchId}>{title}</label>
                    </CardTitle>
                    <CardDescription className="mt-1">{description}</CardDescription>
                </div>
                <Switch id={switchId} checked={enabled} onCheckedChange={onToggle} />
            </CardHeader>
            {children && <CardContent className={cn('divide-y pt-0', !enabled && 'opacity-50')}>{children}</CardContent>}
        </Card>
    );
}

export function AutomationsCentre() {
    const { user } = useUser();
    const { toast } = useToast();
    const { tenants, isInitialized } = useTenants();
    const { properties } = useProperties();
    const { messageLogs } = useMessageLog();

    const [saved, setSaved] = useState<AutomationSettings | null>(null);
    const [draft, setDraft] = useState<AutomationSettings | null>(null);
    const [meta, setMeta] = useState<{ scheduled: boolean; ownerEmail: string | null; everSaved: boolean }>();
    const [loadError, setLoadError] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (!user) return;
        let cancelled = false;
        (async () => {
            const response = await getAutomationSettings(await user.getIdToken());
            if (cancelled) return;
            if (!response.ok) {
                setLoadError(response.message);
                return;
            }
            setSaved(response.settings);
            setDraft(response.settings);
            setMeta({ scheduled: response.scheduled, ownerEmail: response.ownerEmail, everSaved: response.saved });
        })().catch(() => !cancelled && setLoadError('Automations could not be loaded. Please refresh the page.'));
        return () => {
            cancelled = true;
        };
    }, [user]);

    const isDirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);

    const update = (change: (current: AutomationSettings) => AutomationSettings) => setDraft((current) => (current ? change(current) : current));

    const messagesTenants = draft ? draft.rentReminders.enabled || draft.leaseRenewal.enabled || draft.paymentReceipts.enabled : false;
    const noChannel = Boolean(draft && messagesTenants && !draft.channels.sms && !draft.channels.email);

    const persist = async (next: AutomationSettings) => {
        if (!user) return;
        setIsSaving(true);
        try {
            const response = await saveAutomationSettings(await user.getIdToken(), next);
            if (!response.ok) {
                toast({ variant: 'destructive', title: 'Not saved', description: response.message });
                return;
            }
            setSaved(response.settings);
            setDraft(response.settings);
            setMeta((current) => (current ? { ...current, everSaved: true } : current));
            toast({
                title: isAnyAutomationOn(response.settings) ? 'Automations saved' : 'Automations switched off',
                description: isAnyAutomationOn(response.settings) ? `Mwine will check every morning from ${AUTOMATION_RUN_HOUR}:00.` : 'Nothing will be sent automatically.',
            });
        } catch {
            toast({ variant: 'destructive', title: 'Not saved', description: 'Please check your connection and try again.' });
        } finally {
            setIsSaving(false);
        }
    };

    // Runs happen at 9:00 Lusaka time, so after that the next chance is tomorrow.
    const scheduleStart = useMemo(() => {
        const today = lusakaToday();
        const lusakaHour = (new Date().getUTCHours() + 2) % 24;
        return lusakaHour >= AUTOMATION_RUN_HOUR + 1 ? addDays(today, 1) : today;
    }, []);

    const alreadySent = useMemo(
        () => new Set(messageLogs.filter((log) => log.source === 'automation' && log.automationKey).map((log) => log.automationKey as string)),
        [messageLogs]
    );

    const schedule = useMemo(
        () => (draft ? upcomingSchedule(tenants, draft, scheduleStart, 14, alreadySent, properties) : []),
        [draft, tenants, scheduleStart, alreadySent, properties]
    );

    const recentActivity = useMemo(() => messageLogs.filter((log) => log.source === 'automation').slice(0, 8), [messageLogs]);
    const pausedCount = tenants.filter((tenant) => tenant.remindersPaused).length;

    const sample = useMemo(() => {
        const tenant = tenants[0];
        const property = tenant ? properties.find((p) => tenantInProperty(tenant, p)) : properties[0];
        const unit = String(tenant?.unit ?? '4');
        const vocab = propertyVocabulary(property);
        const today = lusakaToday();
        return {
            name: tenant?.name ?? 'Chanda Mwila',
            property: tenant?.property ?? property?.name ?? 'Kabulonga Court',
            unit,
            unit_type: vocab.unitSingular,
            unit_ref: formatUnitReference(unit, vocab),
            amount: formatAmount(tenant?.rentAmount ?? 2500),
            due_date: formatLongDate(addDays(today, 3)),
            lease_end_date: formatLongDate(addDays(today, 60)),
            payment_date: formatLongDate(today),
        };
    }, [tenants, properties]);

    if (loadError) {
        return (
            <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Something went wrong</AlertTitle>
                <AlertDescription>{loadError}</AlertDescription>
            </Alert>
        );
    }

    if (!draft || !saved || !meta) {
        return (
            <div className="space-y-4">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-64 w-full" />
            </div>
        );
    }

    const channelsFor = (tenant: { phone?: string; email?: string }) => [
        ...(draft.channels.sms && tenant.phone ? ['SMS'] : []),
        ...(draft.channels.email && tenant.email ? ['Email'] : []),
    ];

    return (
        <div className="flex flex-col gap-6 pb-24">
            <div>
                <h1 className="text-2xl font-bold tracking-tight">Automations</h1>
                <p className="mt-1 max-w-2xl text-muted-foreground">
                    Mwine checks every tenant from {AUTOMATION_RUN_HOUR}:00 each morning and sends the right message at the right time. You can still message
                    anyone yourself from <Link href="/communication" className="font-medium text-primary underline-offset-4 hover:underline">Communication</Link>.
                </p>
            </div>

            {!meta.scheduled && (
                <Alert>
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Scheduled sending is not active yet</AlertTitle>
                    <AlertDescription>Your settings are saved, and messages will start going out once scheduled sending is switched on for Mwine.</AlertDescription>
                </Alert>
            )}

            {!isAnyAutomationOn(saved) && (
                <Card className="border-primary/30 bg-primary/5">
                    <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-4">
                            <Sparkles className="mt-0.5 h-6 w-6 shrink-0 text-primary" aria-hidden />
                            <div>
                                <p className="font-semibold">Let Mwine follow up for you</p>
                                <p className="text-sm text-muted-foreground">
                                    Reminders {draft.rentReminders.daysBefore} days before rent is due, on the day, and when it is late. Receipts when you log a payment,
                                    renewal notices, and a briefing for you.
                                </p>
                            </div>
                        </div>
                        <Button onClick={() => persist(recommendedSettings(draft))} disabled={isSaving || noChannel} className="shrink-0">
                            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                            Turn on recommended
                        </Button>
                    </CardContent>
                </Card>
            )}

            <div className="grid gap-6 lg:grid-cols-3">
                <div className="flex flex-col gap-6 lg:col-span-2">
                    <SectionCard
                        icon={BellRing}
                        title="Rent reminders"
                        description="Polite reminders before, on and after each tenant's due date. They stop as soon as you log a payment."
                        enabled={draft.rentReminders.enabled}
                        onToggle={(enabled) => update((s) => ({ ...s, rentReminders: { ...s.rentReminders, enabled } }))}
                    >
                        <Row label="Before the due date" hint="Sent once, while the tenant is paid up.">
                            <NumberSelect
                                id="days-before"
                                value={draft.rentReminders.daysBefore}
                                options={DAYS_BEFORE_OPTIONS}
                                suffix={(n) => `${n} day${n === 1 ? '' : 's'} before`}
                                disabled={!draft.rentReminders.enabled}
                                onChange={(daysBefore) => update((s) => ({ ...s, rentReminders: { ...s.rentReminders, daysBefore } }))}
                            />
                        </Row>
                        <Row label="On the due date">
                            <Switch
                                aria-label="Remind on the due date"
                                checked={draft.rentReminders.onDueDate}
                                disabled={!draft.rentReminders.enabled}
                                onCheckedChange={(onDueDate) => update((s) => ({ ...s, rentReminders: { ...s.rentReminders, onDueDate } }))}
                            />
                        </Row>
                        <Row label="When rent is overdue" hint="Starts once the 7 day grace period ends.">
                            <Switch
                                aria-label="Follow up when rent is overdue"
                                checked={draft.rentReminders.overdue}
                                disabled={!draft.rentReminders.enabled}
                                onCheckedChange={(overdue) => update((s) => ({ ...s, rentReminders: { ...s.rentReminders, overdue } }))}
                            />
                        </Row>
                        {draft.rentReminders.overdue && (
                            <Row label="Overdue follow-ups">
                                <NumberSelect
                                    id="overdue-every"
                                    value={draft.rentReminders.overdueEveryDays}
                                    options={OVERDUE_EVERY_OPTIONS}
                                    suffix={(n) => `Every ${n} days`}
                                    disabled={!draft.rentReminders.enabled}
                                    onChange={(overdueEveryDays) => update((s) => ({ ...s, rentReminders: { ...s.rentReminders, overdueEveryDays } }))}
                                />
                                <NumberSelect
                                    id="overdue-max"
                                    value={draft.rentReminders.overdueMaxReminders}
                                    options={OVERDUE_MAX_OPTIONS}
                                    suffix={(n) => `Up to ${n} time${n === 1 ? '' : 's'}`}
                                    disabled={!draft.rentReminders.enabled}
                                    onChange={(overdueMaxReminders) => update((s) => ({ ...s, rentReminders: { ...s.rentReminders, overdueMaxReminders } }))}
                                />
                            </Row>
                        )}
                    </SectionCard>

                    <SectionCard
                        icon={Receipt}
                        title="Payment receipts"
                        description="A receipt goes to the tenant as soon as you log a payment from the last 14 days."
                        enabled={draft.paymentReceipts.enabled}
                        onToggle={(enabled) => update((s) => ({ ...s, paymentReceipts: { enabled } }))}
                    />

                    <SectionCard
                        icon={CalendarClock}
                        title="Lease renewal notices"
                        description="Invites the tenant to discuss renewing before their lease ends."
                        enabled={draft.leaseRenewal.enabled}
                        onToggle={(enabled) => update((s) => ({ ...s, leaseRenewal: { ...s.leaseRenewal, enabled } }))}
                    >
                        <Row label="Send the notice">
                            <NumberSelect
                                id="lease-days"
                                value={draft.leaseRenewal.daysBefore}
                                options={LEASE_NOTICE_OPTIONS}
                                suffix={(n) => `${n} days before`}
                                disabled={!draft.leaseRenewal.enabled}
                                onChange={(daysBefore) => update((s) => ({ ...s, leaseRenewal: { ...s.leaseRenewal, daysBefore } }))}
                            />
                        </Row>
                    </SectionCard>

                    <SectionCard
                        icon={Sunrise}
                        title="Your briefing"
                        description={
                            meta.ownerEmail
                                ? `An email to ${meta.ownerEmail} whenever Mwine sends messages for you, plus a Monday summary of arrears, leases ending, bills and rental tax.`
                                : 'Verify your email address to receive a summary of what Mwine sent and what needs your attention.'
                        }
                        enabled={draft.ownerDigest.enabled}
                        onToggle={(enabled) => update((s) => ({ ...s, ownerDigest: { enabled } }))}
                    />

                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">How messages are sent</CardTitle>
                            <CardDescription>Each message uses your SMS and email allowance, the same as messages you send yourself.</CardDescription>
                        </CardHeader>
                        <CardContent className="divide-y pt-0">
                            <Row label="SMS" hint="Sent to the tenant's phone number.">
                                <Switch
                                    aria-label="Send by SMS"
                                    checked={draft.channels.sms}
                                    onCheckedChange={(sms) => update((s) => ({ ...s, channels: { ...s.channels, sms } }))}
                                />
                            </Row>
                            <Row label="Email" hint="Sent when the tenant has an email address. Replies come to you.">
                                <Switch
                                    aria-label="Send by email"
                                    checked={draft.channels.email}
                                    onCheckedChange={(email) => update((s) => ({ ...s, channels: { ...s.channels, email } }))}
                                />
                            </Row>
                            <div className="space-y-2 py-3">
                                <Label htmlFor="signature">Sign off as</Label>
                                <Input
                                    id="signature"
                                    value={draft.signature}
                                    maxLength={MAX_SIGNATURE_LENGTH}
                                    placeholder="For example, Mwila Properties, 0977 123456"
                                    onChange={(event) => update((s) => ({ ...s, signature: event.target.value }))}
                                />
                                <p className="text-xs text-muted-foreground">Added to the end of every message so tenants know it is from you.</p>
                            </div>
                            {noChannel && <p className="py-3 text-sm font-medium text-destructive">Choose SMS, email or both, or tenants will not receive anything.</p>}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="pb-1">
                            <CardTitle className="text-base">Message wording</CardTitle>
                            <CardDescription>Words in double braces are filled in for each tenant.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Accordion type="single" collapsible>
                                {AUTOMATION_KINDS.map((kind: AutomationKind) => {
                                    const preview = composeMessage(draft, kind, sample);
                                    return (
                                        <AccordionItem key={kind} value={kind}>
                                            <AccordionTrigger className="text-sm">{KIND_LABELS[kind]}</AccordionTrigger>
                                            <AccordionContent className="space-y-3">
                                                <div className="flex flex-wrap gap-1.5">
                                                    {KIND_PLACEHOLDERS[kind].map((placeholder) => (
                                                        <Badge
                                                            key={placeholder}
                                                            variant="outline"
                                                            className="cursor-pointer hover:bg-accent"
                                                            onClick={() =>
                                                                update((s) => ({
                                                                    ...s,
                                                                    templates: { ...s.templates, [kind]: `${s.templates[kind]} {{${placeholder}}}`.slice(0, MAX_TEMPLATE_LENGTH) },
                                                                }))
                                                            }
                                                        >
                                                            {placeholder.replace(/_/g, ' ')}
                                                        </Badge>
                                                    ))}
                                                </div>
                                                <Textarea
                                                    aria-label={`${KIND_LABELS[kind]} message`}
                                                    rows={4}
                                                    maxLength={MAX_TEMPLATE_LENGTH}
                                                    value={draft.templates[kind]}
                                                    onChange={(event) => update((s) => ({ ...s, templates: { ...s.templates, [kind]: event.target.value } }))}
                                                />
                                                <div className="rounded-md border bg-muted/30 p-3 text-sm whitespace-pre-wrap">{preview}</div>
                                                <div className="flex items-center justify-between text-xs text-muted-foreground">
                                                    <span>
                                                        Example for {sample.name}: {smsParts(preview)} SMS
                                                    </span>
                                                    {draft.templates[kind] !== DEFAULT_TEMPLATES[kind] && (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            className="h-7"
                                                            onClick={() => update((s) => ({ ...s, templates: { ...s.templates, [kind]: DEFAULT_TEMPLATES[kind] } }))}
                                                        >
                                                            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset
                                                        </Button>
                                                    )}
                                                </div>
                                            </AccordionContent>
                                        </AccordionItem>
                                    );
                                })}
                            </Accordion>
                        </CardContent>
                    </Card>
                </div>

                <div className="flex flex-col gap-6">
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">Coming up</CardTitle>
                            <CardDescription>
                                The next 14 days with the settings shown, if nothing is paid in the meantime.
                                {pausedCount > 0 && ` ${pausedCount} tenant${pausedCount === 1 ? ' is' : 's are'} paused.`}
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            {!isInitialized ? (
                                <Skeleton className="h-32 w-full" />
                            ) : schedule.length === 0 ? (
                                <p className="py-6 text-center text-sm text-muted-foreground">
                                    {isAnyAutomationOn(draft) ? 'Nothing is due to be sent in the next 14 days.' : 'Switch on an automation to see what Mwine will send.'}
                                </p>
                            ) : (
                                <ul className="divide-y">
                                    {schedule.slice(0, 12).map((item) => {
                                        const tenant = tenants.find((t) => t.id === item.tenantId);
                                        const channels = tenant ? channelsFor(tenant) : [];
                                        return (
                                            <li key={`${item.tenantId}|${item.key}`} className="flex items-start justify-between gap-3 py-2.5">
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm font-medium">{item.tenantName}</p>
                                                    <p className="text-xs text-muted-foreground">{KIND_LABELS[item.kind]}</p>
                                                    {channels.length === 0 && <p className="text-xs text-destructive">No contact details for the chosen channels</p>}
                                                </div>
                                                <span className="shrink-0 text-xs font-medium text-muted-foreground">
                                                    {isSameDay(item.date, lusakaToday()) ? 'Today' : isSameDay(item.date, addDays(lusakaToday(), 1)) ? 'Tomorrow' : format(item.date, 'EEE d MMM')}
                                                </span>
                                            </li>
                                        );
                                    })}
                                    {schedule.length > 12 && <li className="py-2.5 text-xs text-muted-foreground">and {schedule.length - 12} more</li>}
                                </ul>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">Recently sent</CardTitle>
                        </CardHeader>
                        <CardContent>
                            {recentActivity.length === 0 ? (
                                <p className="py-6 text-center text-sm text-muted-foreground">Automated messages will appear here.</p>
                            ) : (
                                <ul className="divide-y">
                                    {recentActivity.map((log) => (
                                        <li key={log.id} className="flex items-start justify-between gap-3 py-2.5">
                                            <div className="min-w-0">
                                                <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                                                    {log.method === 'Email' ? <Mail className="h-3.5 w-3.5 shrink-0" aria-label="Email" /> : <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-label="SMS" />}
                                                    {log.tenantName}
                                                </p>
                                                <p className="text-xs text-muted-foreground">
                                                    {log.kind && log.kind in KIND_LABELS ? KIND_LABELS[log.kind as AutomationKind] : 'Automated message'} ·{' '}
                                                    {formatDistanceToNow(new Date(log.date), { addSuffix: true })}
                                                </p>
                                            </div>
                                            <Badge variant={log.status?.startsWith('Failed') ? 'destructive' : 'secondary'} className="shrink-0">
                                                {log.status?.startsWith('Failed') ? 'Failed' : log.status ?? 'Sent'}
                                            </Badge>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            <Link href="/communication?tab=logs" className="mt-3 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
                                All message logs
                            </Link>
                        </CardContent>
                    </Card>
                </div>
            </div>

            {isDirty && (
                <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 px-4 py-3 backdrop-blur sm:pl-24">
                    <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
                        <p className="text-sm text-muted-foreground">You have unsaved changes.</p>
                        <div className="flex gap-2">
                            <Button variant="outline" onClick={() => setDraft(saved)} disabled={isSaving}>
                                Discard
                            </Button>
                            <Button onClick={() => persist(draft)} disabled={isSaving || noChannel}>
                                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Save changes
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
