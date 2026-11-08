'use server';

/**
 * The Requests inbox: applications from Apply codes and reports from Report
 * codes. Each action is a public endpoint, so each checks the caller's ID token
 * and works only inside that account: the UID comes from the token, never from
 * what the browser sends.
 */
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyIdToken } from '@/lib/server-auth';
import {
  InboxError,
  approveApplication,
  countNewRequests,
  deleteApplication,
  deleteTicket,
  loadInbox,
  updateApplication,
  updateTicket,
} from '@/lib/requests/inbox';
import {
  applicationPatchSchema,
  isDocId,
  ticketPatchSchema,
  type Inbox,
  type InboxApplication,
  type InboxTicket,
  type RequestCounts,
} from '@/lib/requests/shared';

export type ActionResult<T> = { ok: true; value: T } | { ok: false; message: string };

const MESSAGES = {
  'not-found': 'This request no longer exists. It may have been deleted.',
  'no-vendor': 'That vendor no longer exists.',
  'no-tenant': 'We could not find the tenant you added. Please try again.',
} as const;

async function run<T>(idToken: unknown, work: (uid: string) => Promise<T>): Promise<ActionResult<T>> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, message: 'Please sign in again.' };
  try {
    return { ok: true, value: await work(decoded.uid) };
  } catch (error) {
    if (error instanceof InboxError) return { ok: false, message: MESSAGES[error.reason] };
    // The code only: never what an applicant or reporter wrote.
    console.error('[Requests] Action failed:', (error as { code?: unknown })?.code ?? 'unknown');
    return { ok: false, message: 'Something went wrong. Please try again.' };
  }
}

const invalid = (message = 'That change is not allowed.') => ({ ok: false as const, message });

export async function getInbox(idToken: string): Promise<ActionResult<Inbox>> {
  return run(idToken, (uid) => loadInbox(getAdminDb(), uid));
}

export async function getRequestCounts(idToken: string): Promise<ActionResult<RequestCounts>> {
  return run(idToken, (uid) => countNewRequests(getAdminDb(), uid));
}

export async function changeApplication(idToken: string, id: unknown, patch: unknown): Promise<ActionResult<InboxApplication>> {
  const parsed = applicationPatchSchema.safeParse(patch);
  if (!isDocId(id) || !parsed.success) return invalid(parsed.success ? undefined : parsed.error.issues[0]?.message);
  // Approving goes through markApplicationApproved, once the tenant exists.
  if (parsed.data.status === 'approved') return invalid('Add the tenant first, then the application is marked approved.');
  return run(idToken, (uid) => updateApplication(getAdminDb(), uid, id, parsed.data));
}

export async function markApplicationApproved(idToken: string, id: unknown, tenantId: unknown): Promise<ActionResult<InboxApplication>> {
  if (!isDocId(id) || !isDocId(tenantId)) return invalid();
  return run(idToken, (uid) => approveApplication(getAdminDb(), uid, id, tenantId));
}

export async function changeTicket(idToken: string, id: unknown, patch: unknown): Promise<ActionResult<InboxTicket>> {
  const parsed = ticketPatchSchema.safeParse(patch);
  if (!isDocId(id) || !parsed.success) return invalid(parsed.success ? undefined : parsed.error.issues[0]?.message);
  return run(idToken, (uid) => updateTicket(getAdminDb(), uid, id, parsed.data));
}

export async function removeApplication(idToken: string, id: unknown): Promise<ActionResult<null>> {
  if (!isDocId(id)) return invalid();
  return run(idToken, async (uid) => {
    await deleteApplication(getAdminDb(), uid, id);
    return null;
  });
}

export async function removeTicket(idToken: string, id: unknown): Promise<ActionResult<null>> {
  if (!isDocId(id)) return invalid();
  return run(idToken, async (uid) => {
    await deleteTicket(getAdminDb(), uid, id);
    return null;
  });
}
