import crypto from 'crypto';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { hasActiveAccess } from '@/lib/subscription-access';
import type { UserProfile } from '@/lib/types';

/** Verifies a Firebase ID token, returning its claims or null if it is invalid. */
export async function verifyIdToken(idToken: unknown): Promise<DecodedIdToken | null> {
    if (typeof idToken !== 'string' || !idToken) return null;

    try {
        return await getAdminAuth().verifyIdToken(idToken);
    } catch {
        return null;
    }
}

/** Returns the caller's UID from a request's `Authorization: Bearer` header. */
export async function getUidFromRequest(req: Request): Promise<string | null> {
    const header = req.headers.get('authorization') ?? '';
    const decoded = await verifyIdToken(header.replace(/^Bearer\s+/i, ''));
    return decoded?.uid ?? null;
}

/** Returns the caller's UID if the token is valid and their account has access. */
export async function getSubscribedUid(idToken: unknown): Promise<string | null> {
    const decoded = await verifyIdToken(idToken);
    if (!decoded) return null;

    const profile = await getAdminDb().collection('users').doc(decoded.uid).get();
    return hasActiveAccess(profile.data() as UserProfile | undefined) ? decoded.uid : null;
}

/** Constant-time comparison for shared secrets. */
export function secretsMatch(provided: string | null, expected: string | undefined): boolean {
    if (!provided || !expected) return false;

    const providedHash = crypto.createHash('sha256').update(provided).digest();
    const expectedHash = crypto.createHash('sha256').update(expected).digest();
    return crypto.timingSafeEqual(providedHash, expectedHash);
}
