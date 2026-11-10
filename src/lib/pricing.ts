/**
 * Assetta's pricing formula. The landing page, /billing and the payment routes
 * all read from here, so a price change is made in this one file.
 *
 *   monthly total = platform fee + graduated unit fee + SMS bundle + email bundle
 *   yearly total  = monthly total x YEARLY_PAID_MONTHS
 *
 * A billable unit is one space rented to a separate tenant with its own rent,
 * such as a flat, house, shop, or a boarding house room. Vacant units count.
 *
 * To sell a new feature by usage, add it to METERED_FEATURES and to
 * PlanSelection.
 */

export const TRIAL_DAYS = 14;
export const TRIAL_ALLOWANCES = { sms: 20, email: 100 };

/** Monthly allowances for accounts that paid before this pricing existed. */
export const LEGACY_ALLOWANCES = { sms: 300, email: 500 };

export const PLATFORM_FEE = 674.99;

export const MAX_UNITS = 100000;

/** Each unit is charged at the rate of the band it falls in. */
export const PLANS = [
    {
        key: 'pro',
        name: 'Assetta Pro',
        bands: [
            { upTo: 20, rate: 49 },
            { upTo: 100, rate: 39 },
            { upTo: 300, rate: 29 },
            { upTo: Infinity, rate: 19 },
        ],
    },
    {
        key: 'portfolio',
        name: 'Assetta Portfolio',
        bands: [
            { upTo: 20, rate: 69 },
            { upTo: 100, rate: 55 },
            { upTo: 300, rate: 41 },
            { upTo: Infinity, rate: 27 },
        ],
    },
] as const;

/**
 * Features reserved for particular plans. Check with planIncludes on the server
 * before doing the work, and in the browser only to decide what to show.
 */
export const PLAN_FEATURES = {
    /** QR codes for tenant applications and maintenance reports. */
    qrCodes: ['portfolio'],
} as const satisfies Record<string, readonly PlanTierKey[]>;

type PlanTierKey = (typeof PLANS)[number]['key'];
export type PlanFeature = keyof typeof PLAN_FEATURES;

/** Features a current free trial includes, so landlords can try them before choosing a plan. */
export const TRIAL_FEATURES: readonly PlanFeature[] = ['qrCodes'];

/**
 * Who is asking. Build it with planAccess in src/lib/subscription-access.ts,
 * which sets isTrial only while the trial is current and tier only while paid
 * access is current.
 */
export type PlanAccess = { tier?: string | null; isAdmin?: boolean; isTrial?: boolean };

/** Owner (admin) accounts get every feature, whatever their plan. */
export function planIncludes(access: PlanAccess, feature: PlanFeature): boolean {
    if (access.isAdmin) return true;
    if (access.isTrial) return TRIAL_FEATURES.includes(feature);
    return (PLAN_FEATURES[feature] as readonly string[]).includes(String(access.tier));
}

/** Yearly plans pay for 10 months and get 12: two months included, about 17% less. */
export const YEARLY_PAID_MONTHS = 10;

export const METERED_FEATURES = [
    {
        key: 'sms',
        label: 'SMS messages',
        question: 'SMS each month',
        // Small bundles so a landlord pays for the texts they need. No bundle costs
        // less per text than the 500 bundle (K0.80) until 1,000 and above.
        // Approved 9 November 2026.
        options: [
            { quantity: 0, price: 0 },
            { quantity: 50, price: 49 },
            { quantity: 150, price: 129 },
            { quantity: 300, price: 249 },
            { quantity: 500, price: 399 },
            { quantity: 1000, price: 749 },
            { quantity: 2000, price: 1399 },
            { quantity: 5000, price: 2999 },
            { quantity: 20000, price: 9999 },
        ],
    },
    {
        key: 'email',
        label: 'Emails',
        question: 'Invoice emails each month',
        options: [
            { quantity: 500, price: 0 },
            { quantity: 2000, price: 49 },
            { quantity: 5000, price: 99 },
            { quantity: 20000, price: 299 },
        ],
    },
] as const;

export type PlanTier = (typeof PLANS)[number]['key'];
export type MeteredKey = (typeof METERED_FEATURES)[number]['key'];
export type BillingCycle = 'monthly' | 'yearly';

export type PlanSelection = {
    tier: PlanTier;
    units: number;
    sms: number;
    email: number;
    cycle: BillingCycle;
};

export type PlanQuote = {
    lines: { label: string; amount: number }[];
    monthlyTotal: number;
    /** What the customer pays now for the selected billing cycle. */
    amountDue: number;
    yearlySaving: number;
};

// The SMS bundle matches recommendedSms(20): two texts a unit, rounded up to a bundle.
export const DEFAULT_PLAN: PlanSelection = { tier: 'pro', units: 20, sms: 50, email: 500, cycle: 'monthly' };

/** Money is added and compared in whole ngwee, so decimals cannot drift. */
export function toNgwee(kwacha: number): number {
    return Math.round(kwacha * 100);
}

function planFor(tier: PlanTier) {
    return PLANS.find((plan) => plan.key === tier) ?? PLANS[0];
}

export function unitFee(tier: PlanTier, units: number): number {
    let fee = 0;
    let previousLimit = 0;

    for (const band of planFor(tier).bands) {
        const unitsInBand = Math.min(units, band.upTo) - previousLimit;
        if (unitsInBand <= 0) break;
        fee += unitsInBand * band.rate;
        previousLimit = band.upTo;
    }

    return fee;
}

function featurePrice(key: MeteredKey, quantity: number): number | null {
    const feature = METERED_FEATURES.find((candidate) => candidate.key === key);
    const option = feature?.options.find((candidate) => candidate.quantity === quantity);
    return option ? option.price : null;
}

/** Validates untrusted input. The server only ever prices a parsed plan. */
export function parsePlan(input: unknown): PlanSelection | null {
    const plan = input as Partial<PlanSelection> | null | undefined;
    const units = Number(plan?.units);
    const sms = Number(plan?.sms);
    const email = Number(plan?.email);
    const cycle = plan?.cycle;
    const tier = plan?.tier;

    if (!Number.isInteger(units) || units < 1 || units > MAX_UNITS) return null;
    if (cycle !== 'monthly' && cycle !== 'yearly') return null;
    if (!PLANS.some((candidate) => candidate.key === tier)) return null;
    if (featurePrice('sms', sms) === null || featurePrice('email', email) === null) return null;

    return { tier: tier as PlanTier, units, sms, email, cycle };
}

export function quotePlan(plan: PlanSelection): PlanQuote {
    const lines = [
        { label: 'Platform fee', amount: PLATFORM_FEE },
        {
            label: `${planFor(plan.tier).name}, ${formatNumber(plan.units)} ${plan.units === 1 ? 'unit' : 'units'}`,
            amount: unitFee(plan.tier, plan.units),
        },
        ...(plan.sms > 0 ? [{ label: `${formatNumber(plan.sms)} SMS`, amount: featurePrice('sms', plan.sms) ?? 0 }] : []),
        { label: `${formatNumber(plan.email)} emails`, amount: featurePrice('email', plan.email) ?? 0 },
    ];
    const monthlyNgwee = lines.reduce((total, line) => total + toNgwee(line.amount), 0);
    const yearlyNgwee = monthlyNgwee * YEARLY_PAID_MONTHS;

    return {
        lines,
        monthlyTotal: monthlyNgwee / 100,
        amountDue: (plan.cycle === 'yearly' ? yearlyNgwee : monthlyNgwee) / 100,
        yearlySaving: (monthlyNgwee * 12 - yearlyNgwee) / 100,
    };
}

/** Suggests the smallest bundle that allows two reminders per unit each month. */
export function recommendedSms(units: number): number {
    const options = METERED_FEATURES[0].options.filter((option) => option.quantity > 0);
    const match = options.find((option) => option.quantity >= units * 2);
    return (match ?? options[options.length - 1]).quantity;
}

/** A stable key for comparing two plans. */
export function planKey(plan: PlanSelection): string {
    return `${plan.tier}:${plan.units}:${plan.sms}:${plan.email}:${plan.cycle}`;
}

/** Counts billable SMS parts, since a long message is charged as several. */
export function smsParts(message: string): number {
    // A backtick is outside GSM-7, and anything non-ASCII is treated the same way.
    const fitsGsm = /^[\x20-\x5F\x61-\x7E\n\r]*$/.test(message);
    const single = fitsGsm ? 160 : 70;
    const concatenated = fitsGsm ? 153 : 67;
    // These characters take two places in a GSM-7 message.
    const doubled = fitsGsm ? (message.match(/[\^{}\[\]~|\\]/g) ?? []).length : 0;
    const length = message.length + doubled;
    return length <= single ? 1 : Math.ceil(length / concatenated);
}

// A fixed locale keeps server and browser output identical during hydration.
export function formatNumber(value: number): string {
    return value.toLocaleString('en-US');
}

export function formatKwacha(amount: number): string {
    const decimals = Number.isInteger(amount) ? 0 : 2;
    return `K${amount.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}
