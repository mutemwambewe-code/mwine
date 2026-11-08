import type { UserProfile } from '@/lib/types';
import type { PlanAccess } from '@/lib/pricing';

/** Days of access kept after a period ends, to allow for mobile money delays. */
export const SUBSCRIPTION_GRACE_DAYS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

type AccessFields = Partial<
    Pick<UserProfile, 'role' | 'subscription_status' | 'trial_end_date' | 'current_period_end'>
>;

function isWithinGrace(endDate: string | null | undefined, now: Date): boolean {
    // No end date means access was granted by hand and has no expiry.
    if (!endDate) return true;

    const end = new Date(endDate).getTime();
    if (Number.isNaN(end)) return false;
    return now.getTime() <= end + SUBSCRIPTION_GRACE_DAYS * DAY_MS;
}

export function isPaidAccessCurrent(profile: AccessFields | undefined, now = new Date()): boolean {
    return profile?.subscription_status === 'ACTIVE' && isWithinGrace(profile.current_period_end, now);
}

export function isTrialCurrent(profile: AccessFields | undefined, now = new Date()): boolean {
    // Every trial the server grants has an end date. One without is treated as
    // over, so a malformed record can never become a free account with no expiry.
    return (
        profile?.subscription_status === 'TRIAL' &&
        Boolean(profile.trial_end_date) &&
        isWithinGrace(profile.trial_end_date, now)
    );
}

/** The single access rule, used by both the client gate and server checks. */
export function hasActiveAccess(profile: AccessFields | undefined, now = new Date()): boolean {
    return profile?.role === 'ADMIN' || isPaidAccessCurrent(profile, now) || isTrialCurrent(profile, now);
}

/**
 * What planIncludes (src/lib/pricing.ts) needs to know about an account. The
 * tier comes from the server-only billing profile, and counts only while paid
 * access is current, so a lapsed Portfolio account loses Portfolio features.
 */
export function planAccess(
    profile: AccessFields | undefined,
    tier: string | null | undefined,
    now = new Date()
): PlanAccess {
    return {
        isAdmin: profile?.role === 'ADMIN',
        isTrial: isTrialCurrent(profile, now),
        tier: isPaidAccessCurrent(profile, now) ? tier ?? null : null,
    };
}
