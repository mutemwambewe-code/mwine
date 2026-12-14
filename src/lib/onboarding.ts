import { phoneKey } from '@/lib/phone';

export const TENANT_PORTAL_WELCOME_PREFIX = 'mwine_portal_welcome_v1:';
export const OWNER_WELCOME_DONE_PREFIX = 'mwine_owner_welcome_v1:';

/**
 * Builds the tenant SMS sign-in URL with an optional pre-filled phone number.
 * Never embeds UIDs, tenant IDs, or secrets in the URL.
 */
export function buildTenantPortalSignInUrl(baseOrigin: string, rawPhone?: string): string {
  const cleanOrigin = (baseOrigin || 'https://assetta.site').replace(/\/+$/, '');
  const normalized = rawPhone ? phoneKey(rawPhone) || rawPhone.trim() : '';
  if (!normalized) {
    return `${cleanOrigin}/login?mode=tenant`;
  }
  return `${cleanOrigin}/login?mode=tenant&phone=${encodeURIComponent(normalized)}`;
}

/**
 * Builds a friendly, concise welcome message a landlord can send via WhatsApp or SMS
 * right after adding a tenant or approving a rental application.
 */
export function buildTenantWelcomeMessage(input: {
  tenantName: string;
  propertyName: string;
  unitLabel?: string;
  unitSingular?: string;
  baseOrigin: string;
  phone?: string;
}): string {
  const firstName = input.tenantName.trim().split(/\s+/)[0] || 'there';
  const unitNoun = input.unitSingular?.trim() || 'Unit';
  const spacePart = input.unitLabel?.trim()
    ? ` (${unitNoun} ${input.unitLabel.trim().replace(new RegExp(`^${unitNoun}\\s+`, 'i'), '')})`
    : '';
  const signInUrl = buildTenantPortalSignInUrl(input.baseOrigin, input.phone);

  return `Hello ${firstName}, welcome to ${input.propertyName.trim()}${spacePart}. You can check your rent balance, payment details, receipts, and request repairs anytime on Mwine: ${signInUrl} (Sign in with your mobile number — no password needed.)`;
}

export function tenantWelcomeStorageKey(tenantName: string, propertyName: string): string {
  const slug = `${tenantName}:${propertyName}`.toLowerCase().replace(/[^a-z0-9:]+/g, '-');
  return `${TENANT_PORTAL_WELCOME_PREFIX}${slug}`;
}

export function ownerWelcomeStorageKey(uid: string): string {
  return `${OWNER_WELCOME_DONE_PREFIX}${uid}`;
}
