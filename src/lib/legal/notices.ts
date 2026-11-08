/**
 * Notices the Data Protection Act requires in messages to tenants. Section 61(5)
 * says a data subject's rights must be brought to their attention, clearly and
 * separately, in the first communication with them. Emails carry the notice
 * every time; an SMS carries it once per tenant, because it costs the landlord
 * part of a message.
 */
import { escapeHtml } from '@/lib/html';

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || 'https://assetta.site').replace(/\/+$/, '');
}

/** The privacy page, written short for SMS: no scheme. */
export function privacyLinkForSms(): string {
  return `${siteUrl().replace(/^https?:\/\//, '')}/privacy`;
}

export function smsRightsNotice(): string {
  return `Your data rights: ${privacyLinkForSms()}`;
}

/** Adds the rights notice on its own line to a tenant's first SMS. */
export function withFirstSmsNotice(text: string, alreadyNotified: boolean): string {
  return alreadyNotified ? text : `${text}\n${smsRightsNotice()}`;
}

/**
 * A short, separate paragraph for every email to a tenant: who keeps their
 * details, what they can ask for, and where the full policy is.
 */
export function tenantRightsFooterHtml(landlordName: string): string {
  const landlord = escapeHtml(landlordName || 'Your property manager');
  const link = `${siteUrl()}/privacy`;
  return `${landlord} keeps your details in Assetta to manage your tenancy. You can ask them to show, correct or delete your details, or to stop reminders, and you can complain to the Data Protection Commissioner. <a href="${escapeHtml(link)}" style="color:inherit;">How your data is handled</a>.`;
}
