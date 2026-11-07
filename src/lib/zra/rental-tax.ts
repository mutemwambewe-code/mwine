import { toNgwee } from '@/lib/pricing';
import type { Property, Tenant } from '@/lib/types';

/**
 * Zambian rental income tax. Rent is taxed on the gross amount received, with no
 * deduction for expenses, and each month is due by the 14th of the next month.
 *
 * Rates come from the Charging Schedule to the Income Tax Act: Act No. 17 of 2025
 * from charge year 2026, and Act No. 22 of 2024 for the 16% rate from 2025.
 *
 * Annual limits are divided by 12 to tax each month on its own, which matches how
 * Parliament's budget brief states the K30,000 limit as K2,500 per month.
 */
export const RENTAL_TAX_YEARS = [
    { fromYear: 2026, nilLimit: 30_000, lowerRate: 4, upperLimit: 800_000, upperRate: 16 },
    { fromYear: 2025, nilLimit: 12_000, lowerRate: 4, upperLimit: 800_000, upperRate: 16 },
    { fromYear: 2022, nilLimit: 12_000, lowerRate: 4, upperLimit: 800_000, upperRate: 12.5 },
];

/** Section 6 of ZRA's rental income guide: VAT applies to commercial lets only. */
export const COMMERCIAL_RENT_VAT_RATE = 16;

export const TAX_ONLINE_URL = 'https://portal.zra.org.zm/';

const COMMERCIAL_PROPERTY_TYPES: Property['type'][] = ['Shopping Complex'];

export type RentReceipt = {
    tenantName: string;
    property: string;
    unit: string;
    date: string;
    amount: number;
    method: string;
    reference: string;
    commercial: boolean;
};

export type MonthlyTax = {
    /** The month the rent was received, as YYYY-MM. */
    period: string;
    dueDate: Date;
    grossRent: number;
    commercialRent: number;
    tax: number;
    /** The tax if the rate for the year's rent applied to all of it. See below. */
    taxAtSingleRate: number;
    vat: number;
    receipts: RentReceipt[];
};

export function ratesForYear(year: number) {
    return RENTAL_TAX_YEARS.find((rates) => year >= rates.fromYear) ?? RENTAL_TAX_YEARS[RENTAL_TAX_YEARS.length - 1];
}

/** True once a year is later than any rates this file was written against. */
export function ratesNeedReview(year: number): boolean {
    return year > RENTAL_TAX_YEARS[0].fromYear;
}

/** Taxes each slice of one month's rent at the rate of the band it falls in. */
export function monthlyRentalTax(year: number, grossRent: number): number {
    const { nilLimit, lowerRate, upperLimit, upperRate } = ratesForYear(year);
    const gross = toNgwee(grossRent);
    const monthlyNil = toNgwee(nilLimit) / 12;
    const monthlyUpper = toNgwee(upperLimit) / 12;

    const lowerBand = Math.max(0, Math.min(gross, monthlyUpper) - monthlyNil);
    const upperBand = Math.max(0, gross - monthlyUpper);

    return Math.round((lowerBand * lowerRate) / 100 + (upperBand * upperRate) / 100) / 100;
}

/**
 * ZRA's 2022 guide charges the top rate on all of a large landlord's rent, while
 * the Act and the 2026 budget commentary read as bands. This is the guide's
 * reading, shown beside the banded figure so a landlord can raise it with ZRA.
 */
export function singleRateRentalTax(year: number, grossRent: number): number {
    const { nilLimit, lowerRate, upperLimit, upperRate } = ratesForYear(year);
    const annualised = grossRent * 12;
    const rate = annualised <= nilLimit ? 0 : annualised <= upperLimit ? lowerRate : upperRate;
    return Math.round((toNgwee(grossRent) * rate) / 100) / 100;
}

/** The 14th of the month after the rent was received. */
export function dueDateFor(year: number, month: number): Date {
    return new Date(year, month + 1, 14);
}

export function isCommercial(type: Property['type'] | undefined): boolean {
    return type !== undefined && COMMERCIAL_PROPERTY_TYPES.includes(type);
}

/** Lists every completed rent payment, since tax follows the month of receipt. */
export function collectReceipts(tenants: Tenant[], properties: Property[]): RentReceipt[] {
    return tenants.flatMap((tenant) => {
        const property = properties.find((candidate) => candidate.id === tenant.propertyId || candidate.name === tenant.property);

        return (tenant.paymentHistory ?? [])
            .filter((payment) => payment.amount > 0 && (payment.status ?? 'completed') === 'completed')
            .map((payment) => ({
                tenantName: tenant.name,
                property: tenant.property,
                unit: tenant.unit,
                date: payment.date,
                amount: payment.amount,
                method: payment.method,
                reference: payment.reference ?? '',
                commercial: isCommercial(property?.type),
            }));
    });
}

export function monthlyTaxForYear(receipts: RentReceipt[], year: number, vatRegistered: boolean): MonthlyTax[] {
    return Array.from({ length: 12 }, (_, month) => {
        const inMonth = receipts.filter((receipt) => {
            const date = new Date(receipt.date);
            return date.getFullYear() === year && date.getMonth() === month;
        });
        const grossRent = inMonth.reduce((total, receipt) => total + toNgwee(receipt.amount), 0) / 100;
        const commercialRent =
            inMonth.filter((receipt) => receipt.commercial).reduce((total, receipt) => total + toNgwee(receipt.amount), 0) / 100;

        return {
            period: `${year}-${String(month + 1).padStart(2, '0')}`,
            dueDate: dueDateFor(year, month),
            grossRent,
            commercialRent,
            tax: monthlyRentalTax(year, grossRent),
            taxAtSingleRate: singleRateRentalTax(year, grossRent),
            vat: vatRegistered ? Math.round((toNgwee(commercialRent) * COMMERCIAL_RENT_VAT_RATE) / 100) / 100 : 0,
            receipts: inMonth,
        };
    });
}
