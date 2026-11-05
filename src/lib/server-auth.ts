import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import type { UserProfile } from '@/lib/types';

/** Verifies a Firebase ID token, returning the user's UID or null if it is invalid. */
export async function getUidFromIdToken(idToken: unknown): Promise<string | null> {
    if (typeof idToken !== 'string' || !idToken) return null;

    try {
        const decoded = await getAdminAuth().verifyIdToken(idToken);
        return decoded.uid;
    } catch {
        return null;
    }
}

/** Same access rule as useSubscription, enforced on the server. */
export function hasActiveAccess(
    profile: Pick<UserProfile, 'role' | 'subscription_status'> | undefined
): boolean {
    if (!profile) return false;
    return (
        profile.role === 'ADMIN' ||
        profile.subscription_status === 'ACTIVE' ||
        profile.subscription_status === 'TRIAL'
    );
}

/** Returns the caller's UID if the token is valid and their account has access. */
export async function getSubscribedUid(idToken: unknown): Promise<string | null> {
    const uid = await getUidFromIdToken(idToken);
    if (!uid) return null;

    const profile = await getAdminDb().collection('users').doc(uid).get();
    return hasActiveAccess(profile.data() as UserProfile | undefined) ? uid : null;
}
