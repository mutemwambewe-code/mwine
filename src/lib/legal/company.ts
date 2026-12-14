/**
 * The business behind Mwine, shown on /terms, /privacy and the site footer.
 * Section 63 of the Electronic Communications and Transactions Act, 2021
 * requires an online supplier to publish these details. Fill in the blanks
 * before publishing; an empty value is left off the pages.
 */
export const COMPANY = {
  tradingName: 'Mwine',
  /** The legal name registered with PACRA. */
  legalName: 'PropBot Property Managers Limited',
  /** For example "a private company limited by shares". */
  legalStatus: '',
  /** PACRA registration number. */
  registrationNumber: '',
  /** Names of the directors or other office bearers. */
  officeBearers: [] as string[],
  /** Physical address in Zambia for notices and legal service. */
  address: '',
  phone: '',
  email: 'mutemwa@assetta.site',
  website: 'assetta.site',
  /** The data protection officer's name or role (Data Protection Act, s48). */
  dataProtectionOfficer: '',
  /** Registration number from the Data Protection Commissioner, once issued. */
  odpcRegistration: '',
  /** Authorisation from the Commissioner for storing data outside Zambia (s71), once issued. */
  transferAuthorisation: '',
  /** Whether prices include VAT. Null until decided. */
  vatRegistered: null as boolean | null,
};

/**
 * The version of the Terms of Service and Privacy Policy. Changing it asks every
 * account holder to accept the new version the next time they open the app.
 */
export const LEGAL_VERSION = '2026-11-07';

/** The date shown on both pages. Change it with every edit; raise LEGAL_VERSION too when account holders must accept again. */
export const LEGAL_EFFECTIVE_DATE = '10 November 2026';

/** "Mwine is run by X, a Y, PACRA number Z" with the blanks left out. */
export function supplierLine(): string {
  const parts = [COMPANY.legalName || COMPANY.tradingName];
  if (COMPANY.legalStatus) parts.push(COMPANY.legalStatus);
  if (COMPANY.registrationNumber) parts.push(`PACRA number ${COMPANY.registrationNumber}`);
  return parts.join(', ');
}
