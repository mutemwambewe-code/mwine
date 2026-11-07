/**
 * Who may use QR codes, and when a printed code still accepts submissions.
 * Pure, so the server checks and the manager screens agree.
 */
import { planIncludes } from '@/lib/pricing';
import { SUBSCRIPTION_GRACE_DAYS, planAccess } from '@/lib/subscription-access';
import type { QrCodeType, UserProfile } from '@/lib/types';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * After a Portfolio payment lapses, Report codes keep accepting reports for this
 * many days beyond the usual grace period, so residents are not cut off because
 * a landlord paid late. Apply codes pause straight away.
 */
export const LAPSED_REPORT_DAYS = 30;

type AccountFields = Partial<Pick<UserProfile, 'role' | 'subscription_status' | 'trial_end_date' | 'current_period_end'>>;

/** Portfolio, a current free trial, or an owner (admin) account. Needed to create or replace codes. */
export function hasQrAccess(profile: AccountFields | undefined, tier: string | null | undefined, now = new Date()): boolean {
  return planIncludes(planAccess(profile, tier, now), 'qrCodes');
}

/**
 * Whether a printed code of this type accepts submissions right now. On Pro, or
 * once a trial has ended unpaid, codes show the neutral "no longer active" page.
 */
export function acceptsSubmissions(
  type: QrCodeType,
  profile: AccountFields | undefined,
  tier: string | null | undefined,
  now = new Date()
): boolean {
  if (hasQrAccess(profile, tier, now)) return true;
  if (type !== 'report' || tier !== 'portfolio' || !profile?.current_period_end) return false;

  const end = new Date(profile.current_period_end).getTime();
  if (Number.isNaN(end)) return false;
  return now.getTime() <= end + (SUBSCRIPTION_GRACE_DAYS + LAPSED_REPORT_DAYS) * DAY_MS;
}
