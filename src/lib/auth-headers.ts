import type { User } from 'firebase/auth';

/** Builds the Authorization header that server routes use to identify the caller. */
export async function authHeaders(user: User | null | undefined): Promise<Record<string, string>> {
    if (!user) return {};
    return { Authorization: `Bearer ${await user.getIdToken()}` };
}
