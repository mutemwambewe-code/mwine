// Shared by the browser and the server, so it must stay free of server-only imports.

export const AUTOMATION_KINDS = ['before_due', 'due_today', 'overdue', 'lease_ending', 'payment_receipt'] as const;
export type AutomationKind = (typeof AUTOMATION_KINDS)[number];

export const DAYS_BEFORE_OPTIONS = [1, 3, 5, 7] as const;
export const OVERDUE_EVERY_OPTIONS = [3, 7, 14] as const;
export const OVERDUE_MAX_OPTIONS = [1, 2, 3, 4, 5] as const;
export const LEASE_NOTICE_OPTIONS = [30, 60, 90] as const;

export const MAX_TEMPLATE_LENGTH = 320;
export const MAX_SIGNATURE_LENGTH = 40;

/** The hour automations run, in Lusaka time. Must match the schedule in vercel.json. */
export const AUTOMATION_RUN_HOUR = 9;

export type AutomationSettings = {
    channels: { sms: boolean; email: boolean };
    /** Added to the end of every tenant message, so tenants know who it is from. */
    signature: string;
    rentReminders: {
        enabled: boolean;
        daysBefore: number;
        onDueDate: boolean;
        overdue: boolean;
        overdueEveryDays: number;
        overdueMaxReminders: number;
    };
    leaseRenewal: { enabled: boolean; daysBefore: number };
    paymentReceipts: { enabled: boolean };
    ownerDigest: { enabled: boolean };
    templates: Record<AutomationKind, string>;
};

export const DEFAULT_TEMPLATES: Record<AutomationKind, string> = {
    before_due: 'Hi {{name}}, a reminder that your rent of K{{amount}} for {{property}}, {{unit_ref}} is due on {{due_date}}. Thank you.',
    due_today:
        'Hi {{name}}, your rent of K{{amount}} for {{property}}, {{unit_ref}} is due today. If you have already paid, thank you, and please ignore this message.',
    overdue:
        'Hi {{name}}, your rent balance of K{{amount}} for {{property}}, {{unit_ref}} has been due since {{due_date}}. Please pay as soon as you can, or contact us to agree a payment date.',
    lease_ending: 'Hi {{name}}, your lease for {{property}}, {{unit_ref}} ends on {{lease_end_date}}. Please contact us to discuss renewing it.',
    payment_receipt: 'Hi {{name}}, we have received your payment of K{{amount}} on {{payment_date}} for {{property}}, {{unit_ref}}. Thank you.',
};

export const KIND_LABELS: Record<AutomationKind, string> = {
    before_due: 'Before rent is due',
    due_today: 'On the due date',
    overdue: 'When rent is overdue',
    lease_ending: 'Before a lease ends',
    payment_receipt: 'Payment received',
};

export const EMAIL_SUBJECTS: Record<AutomationKind, string> = {
    before_due: 'Rent reminder',
    due_today: 'Your rent is due today',
    overdue: 'Overdue rent',
    lease_ending: 'Your lease is ending soon',
    payment_receipt: 'Payment received',
};

/** The placeholders each message can use. */
export const KIND_PLACEHOLDERS: Record<AutomationKind, string[]> = {
    before_due: ['name', 'amount', 'due_date', 'property', 'unit', 'unit_ref'],
    due_today: ['name', 'amount', 'due_date', 'property', 'unit', 'unit_ref'],
    overdue: ['name', 'amount', 'due_date', 'property', 'unit', 'unit_ref'],
    lease_ending: ['name', 'lease_end_date', 'property', 'unit', 'unit_ref'],
    payment_receipt: ['name', 'amount', 'payment_date', 'property', 'unit', 'unit_ref'],
};

/** Nothing runs until the landlord switches it on. */
export const DEFAULT_AUTOMATION_SETTINGS: AutomationSettings = {
    channels: { sms: true, email: true },
    signature: '',
    rentReminders: { enabled: false, daysBefore: 3, onDueDate: true, overdue: true, overdueEveryDays: 7, overdueMaxReminders: 3 },
    leaseRenewal: { enabled: false, daysBefore: 60 },
    paymentReceipts: { enabled: false },
    ownerDigest: { enabled: false },
    templates: { ...DEFAULT_TEMPLATES },
};

export function recommendedSettings(current: AutomationSettings): AutomationSettings {
    return {
        ...current,
        rentReminders: { ...current.rentReminders, enabled: true },
        leaseRenewal: { ...current.leaseRenewal, enabled: true },
        paymentReceipts: { enabled: true },
        ownerDigest: { enabled: true },
    };
}

export function isAnyAutomationOn(settings: AutomationSettings): boolean {
    return (
        settings.rentReminders.enabled ||
        settings.leaseRenewal.enabled ||
        settings.paymentReceipts.enabled ||
        settings.ownerDigest.enabled
    );
}

const bool = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
const pick = (value: unknown, options: readonly number[], fallback: number) =>
    options.includes(Number(value)) ? Number(value) : fallback;

/** Removes control characters other than line breaks, and trims to a length. */
export function cleanText(value: unknown, maxLength: number): string {
    if (typeof value !== 'string') return '';
    return value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

/** Turns anything, such as a stored document or a client request, into valid settings. */
export function sanitizeAutomationSettings(input: unknown): AutomationSettings {
    const raw = (input && typeof input === 'object' ? input : {}) as Record<string, any>;
    const defaults = DEFAULT_AUTOMATION_SETTINGS;
    const rent = raw.rentReminders ?? {};
    const lease = raw.leaseRenewal ?? {};

    const templates = {} as Record<AutomationKind, string>;
    for (const kind of AUTOMATION_KINDS) {
        templates[kind] = cleanText(raw.templates?.[kind], MAX_TEMPLATE_LENGTH) || DEFAULT_TEMPLATES[kind];
    }

    return {
        channels: { sms: bool(raw.channels?.sms, defaults.channels.sms), email: bool(raw.channels?.email, defaults.channels.email) },
        signature: cleanText(raw.signature, MAX_SIGNATURE_LENGTH).replace(/\n/g, ' '),
        rentReminders: {
            enabled: bool(rent.enabled, defaults.rentReminders.enabled),
            daysBefore: pick(rent.daysBefore, DAYS_BEFORE_OPTIONS, defaults.rentReminders.daysBefore),
            onDueDate: bool(rent.onDueDate, defaults.rentReminders.onDueDate),
            overdue: bool(rent.overdue, defaults.rentReminders.overdue),
            overdueEveryDays: pick(rent.overdueEveryDays, OVERDUE_EVERY_OPTIONS, defaults.rentReminders.overdueEveryDays),
            overdueMaxReminders: pick(rent.overdueMaxReminders, OVERDUE_MAX_OPTIONS, defaults.rentReminders.overdueMaxReminders),
        },
        leaseRenewal: {
            enabled: bool(lease.enabled, defaults.leaseRenewal.enabled),
            daysBefore: pick(lease.daysBefore, LEASE_NOTICE_OPTIONS, defaults.leaseRenewal.daysBefore),
        },
        paymentReceipts: { enabled: bool(raw.paymentReceipts?.enabled, defaults.paymentReceipts.enabled) },
        ownerDigest: { enabled: bool(raw.ownerDigest?.enabled, defaults.ownerDigest.enabled) },
        templates,
    };
}

/** Fills {{placeholders}}. Unknown ones are left as typed so the landlord can spot them. */
export function renderTemplate(template: string, values: Record<string, string>): string {
    return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) => (key in values ? values[key] : match));
}

/** The final text a tenant receives: the filled template plus the signature. */
export function composeMessage(settings: AutomationSettings, kind: AutomationKind, values: Record<string, string>): string {
    const resolved =
        !('unit_ref' in values) && values.unit
            ? { ...values, unit_ref: `Unit ${values.unit}` }
            : values;
    const body = renderTemplate(settings.templates[kind], resolved);
    return settings.signature ? `${body}\n${settings.signature}` : body;
}

export function formatAmount(amount: number): string {
    return amount.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 });
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "14 November 2026", in the same words on every device. */
export function formatLongDate(date: Date): string {
    return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function ymd(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
