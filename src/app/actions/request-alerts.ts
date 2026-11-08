'use server';

/**
 * The landlord's request alert settings. Each action is a public endpoint, so
 * each checks the caller's ID token; the UID comes from the token. Alerts go
 * only to the phone and verified email on the caller's own account.
 */
import { verifyIdToken } from '@/lib/server-auth';
import {
  defaultAlertDeps,
  readAlertSettings,
  saveAlertPhone,
  saveAlertSettings,
  sendTestAlert,
  type AlertSettingsView,
  type TestOutcome,
} from '@/lib/requests/alerts';

export type AlertActionResult<T> = { ok: true; value: T } | { ok: false; message: string };

async function run<T>(idToken: unknown, work: (uid: string) => Promise<T>): Promise<AlertActionResult<T>> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, message: 'Please sign in again.' };
  try {
    return { ok: true, value: await work(decoded.uid) };
  } catch (error) {
    console.error('[Alerts] Settings action failed:', (error as { code?: unknown })?.code ?? 'unknown');
    return { ok: false, message: 'Something went wrong. Please try again.' };
  }
}

export async function getRequestAlertSettings(idToken: string): Promise<AlertActionResult<AlertSettingsView>> {
  return run(idToken, (uid) => readAlertSettings(defaultAlertDeps(), uid));
}

export async function setRequestAlertSettings(idToken: string, settings: unknown): Promise<AlertActionResult<AlertSettingsView>> {
  const value = settings as { sms?: unknown; email?: unknown } | null;
  if (!value || typeof value.sms !== 'boolean' || typeof value.email !== 'boolean') return { ok: false, message: 'That setting is not valid.' };
  const clean = { sms: value.sms, email: value.email };
  return run(idToken, async (uid) => {
    const deps = defaultAlertDeps();
    await saveAlertSettings(deps, uid, clean);
    return readAlertSettings(deps, uid);
  });
}

export async function sendRequestAlertTest(idToken: string, channel: unknown): Promise<AlertActionResult<TestOutcome>> {
  if (channel !== 'sms' && channel !== 'email') return { ok: false, message: 'Unknown channel.' };
  return run(idToken, (uid) => sendTestAlert(defaultAlertDeps(), uid, channel));
}

/** The number alert texts go to. Empty clears it, falling back to the profile's phone if there is one. */
export async function setRequestAlertPhone(idToken: string, phone: unknown): Promise<AlertActionResult<AlertSettingsView>> {
  if (typeof phone !== 'string' || phone.length > 24) return { ok: false, message: 'Enter a phone number, such as 0971 234 567.' };
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, message: 'Please sign in again.' };
  try {
    const deps = defaultAlertDeps();
    if (!(await saveAlertPhone(deps, decoded.uid, phone))) return { ok: false, message: 'Enter a phone number, such as 0971 234 567.' };
    return { ok: true, value: await readAlertSettings(deps, decoded.uid) };
  } catch (error) {
    console.error('[Alerts] Phone not saved:', (error as { code?: unknown })?.code ?? 'unknown');
    return { ok: false, message: 'Something went wrong. Please try again.' };
  }
}
