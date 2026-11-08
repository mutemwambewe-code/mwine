/**
 * Server-only. Protection for public QR forms: the Cloudflare Turnstile bot
 * check, the visitor's address (only ever stored as a salted hash) and keyed
 * hashes for rate limits and duplicate checks.
 */
import { createHash, createHmac } from 'crypto';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const VERIFY_TIMEOUT_MS = 6000;

export type TurnstileMode = 'on' | 'off' | 'unavailable';

/**
 * 'on' when keys are set. 'off' only outside production with
 * TURNSTILE_DISABLED=true. Otherwise 'unavailable': public forms refuse to
 * save anything (fail closed).
 */
export function turnstileMode(env: NodeJS.ProcessEnv = process.env): TurnstileMode {
  if (env.TURNSTILE_SECRET_KEY && env.TURNSTILE_SITE_KEY) return 'on';
  if (env.NODE_ENV !== 'production' && env.TURNSTILE_DISABLED === 'true') return 'off';
  return 'unavailable';
}

/** The site key for the browser widget, read at request time. Null when the check is off or unavailable. */
export function turnstileSiteKey(env: NodeJS.ProcessEnv = process.env): string | null {
  return turnstileMode(env) === 'on' ? (env.TURNSTILE_SITE_KEY ?? null) : null;
}

/** Asks Cloudflare whether the widget's token is good. Any failure counts as a failed check. */
export async function verifyTurnstile(
  token: string,
  remoteIp: string | null,
  idempotencyKey: string,
  env: NodeJS.ProcessEnv = process.env,
  fetcher: typeof fetch = fetch
): Promise<boolean> {
  const mode = turnstileMode(env);
  if (mode === 'off') return true;
  if (mode === 'unavailable' || !token) return false;

  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY ?? '', response: token, idempotency_key: idempotencyKey });
  if (remoteIp) body.set('remoteip', remoteIp);
  try {
    const response = await fetcher(VERIFY_URL, { method: 'POST', body, signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS) });
    const result = (await response.json()) as { success?: unknown };
    return result.success === true;
  } catch {
    return false;
  }
}

/**
 * The visitor's address. On Vercel, x-real-ip and x-forwarded-for are set by
 * the platform and cannot be forged by the visitor. Never stored as it is.
 */
export function clientIp(headers: Headers): string | null {
  const direct = headers.get('x-real-ip')?.trim();
  if (direct) return direct.slice(0, 64);
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded ? forwarded.slice(0, 64) : null;
}

function hashSecret(env: NodeJS.ProcessEnv = process.env): string {
  if (env.PUBLIC_FORM_HASH_SECRET) return env.PUBLIC_FORM_HASH_SECRET;
  if (env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    return createHash('sha256').update(`assetta-public-forms:${env.FIREBASE_SERVICE_ACCOUNT_KEY}`).digest('base64url');
  }
  if (env.NODE_ENV === 'production') throw new Error('No secret for hashing public form data');
  return 'development-only';
}

/** A salted hash for document IDs: rate-limit counters and duplicate checks. */
export function keyedHash(...parts: string[]): string {
  return createHmac('sha256', hashSecret()).update(parts.join('\u0000')).digest('base64url').slice(0, 32);
}
