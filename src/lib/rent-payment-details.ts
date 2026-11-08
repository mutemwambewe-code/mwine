/**
 * How tenants pay rent: the landlord's own mobile money and bank details, shown
 * on every invoice. Assetta never holds this money. It stands in until tenants
 * can pay rent inside the app.
 *
 * Stored on the landlord's profile as `rent_payment_details`. The landlord edits
 * it from the browser, so everything read back is untrusted: always pass it
 * through sanitizeRentPaymentDetails before showing or sending it.
 */

export const MOBILE_MONEY_NETWORKS = ['MTN MoMo', 'Airtel Money', 'Zamtel Kwacha'] as const;

export type RentPaymentDetails = {
  mobileMoneyNetwork: string;
  mobileMoneyNumber: string;
  mobileMoneyName: string;
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  bankBranch: string;
  bankSwift: string;
  instructions: string;
};

export const EMPTY_RENT_PAYMENT_DETAILS: RentPaymentDetails = {
  mobileMoneyNetwork: '',
  mobileMoneyNumber: '',
  mobileMoneyName: '',
  bankName: '',
  bankAccountName: '',
  bankAccountNumber: '',
  bankBranch: '',
  bankSwift: '',
  instructions: '',
};

/** Longest value kept for each field. Everything else is cut. */
export const RENT_PAYMENT_LIMITS: Record<keyof RentPaymentDetails, number> = {
  mobileMoneyNetwork: 40,
  mobileMoneyNumber: 20,
  mobileMoneyName: 80,
  bankName: 80,
  bankAccountName: 80,
  bankAccountNumber: 40,
  bankBranch: 80,
  bankSwift: 20,
  instructions: 400,
};

function clean(value: unknown, max: number, multiline = false): string {
  if (typeof value !== 'string') return '';
  // Drop control characters (keeping line breaks where allowed) and squeeze spaces.
  const stripped = multiline
    ? value.replace(/[^\S\n]+/g, ' ').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').replace(/\n{3,}/g, '\n\n')
    : value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ');
  return stripped.trim().slice(0, max);
}

/** Returns a clean copy of untrusted input, with every field present. */
export function sanitizeRentPaymentDetails(input: unknown): RentPaymentDetails {
  const source = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const result = { ...EMPTY_RENT_PAYMENT_DETAILS };
  for (const key of Object.keys(RENT_PAYMENT_LIMITS) as (keyof RentPaymentDetails)[]) {
    result[key] = clean(source[key], RENT_PAYMENT_LIMITS[key], key === 'instructions');
  }
  return result;
}

export function hasMobileMoney(details: RentPaymentDetails): boolean {
  return Boolean(details.mobileMoneyNumber);
}

export function hasBank(details: RentPaymentDetails): boolean {
  return Boolean(details.bankAccountNumber);
}

export function hasRentPaymentDetails(details: RentPaymentDetails): boolean {
  return hasMobileMoney(details) || hasBank(details) || Boolean(details.instructions);
}

export type PaymentMethodBlock = { title: string; rows: { label: string; value: string }[] };

/**
 * The payment methods as label and value rows, in display order. One shape for
 * the email, the PDF and the in-app preview, so all three always agree.
 */
export function rentPaymentBlocks(details: RentPaymentDetails): PaymentMethodBlock[] {
  const blocks: PaymentMethodBlock[] = [];
  const row = (label: string, value: string) => (value ? [{ label, value }] : []);

  if (hasMobileMoney(details)) {
    blocks.push({
      title: details.mobileMoneyNetwork || 'Mobile money',
      rows: [...row('Number', details.mobileMoneyNumber), ...row('Name', details.mobileMoneyName)],
    });
  }
  if (hasBank(details)) {
    blocks.push({
      title: 'Bank transfer',
      rows: [
        ...row('Bank', details.bankName),
        ...row('Account name', details.bankAccountName),
        ...row('Account number', details.bankAccountNumber),
        ...row('Branch', details.bankBranch),
        ...row('SWIFT code', details.bankSwift),
      ],
    });
  }
  return blocks;
}

/** A short, stable invoice number for references and file names. */
export function invoiceNumber(invoiceId: string): string {
  return `INV-${invoiceId.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase()}`;
}
