/**
 * Server-only. Protection for public QR forms: the Cloudflare Turnstile bot
 * check, the visitor's address (only ever stored as a salted hash) and keyed
 * hashes for rate limits and duplicate checks.
 */
import { createHash, createHmac } from 'crypto';
import { qrSiteOrigin } from '@/lib/qr/links';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const VERIFY_TIMEOUT_MS = 10_000;
/** Cloudflare's limit for a widget token. */
const MAX_TOKEN_LENGTH = 2048;

/**
 * The assetta.site widget's site key. Public by design (every browser sees it),
 * so it lives here; TURNSTILE_SITE_KEY overrides it, for example with
 * Cloudflare's test key on preview deployments. The secret key is only ever an
 * environment variable.
 */
export const ASSETTA_TURNSTILE_SITE_KEY = '0x4AAAAAAF4tr1l8P-8lADcv';

/** Cloudflare's published test secrets (always pass, always fail, already spent). */
const TEST_SECRET = /^[123]x0{31}AA$/;

export type TurnstileMode = 'on' | 'off' | 'unavailable';

/**
 * 'on' when the secret key is set. 'off' only outside production with
 * TURNSTILE_DISABLED=true. Otherwise 'unavailable': public forms refuse to
 * save anything (fail closed).
 */
export function turnstileMode(env: NodeJS.ProcessEnv = process.env): TurnstileMode {
  if (env.TURNSTILE_SECRET_KEY) return 'on';
  if (env.NODE_ENV !== 'production' && env.TURNSTILE_DISABLED === 'true') return 'off';
  return 'unavailable';
}

/** The site key for the browser widget, read at request time. Null when the check is off or unavailable. */
export function turnstileSiteKey(env: NodeJS.ProcessEnv = process.env): string | null {
  return turnstileMode(env) === 'on' ? env.TURNSTILE_SITE_KEY || ASSETTA_TURNSTILE_SITE_KEY : null;
}

/**
 * Sites a token may have been solved on: TURNSTILE_HOSTNAMES (comma-separated)
 * if set, otherwise the site the QR codes point at, with and without www.
 * Never localhost in production.
 */
export function turnstileHostnames(env: NodeJS.ProcessEnv = process.env): Set<string> {
  const listed = (env.TURNSTILE_HOSTNAMES ?? '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  const host = new URL(qrSiteOrigin(env.NEXT_PUBLIC_APP_URL)).hostname;
  const hosts = listed.length ? listed : [host, host.startsWith('www.') ? host.slice(4) : `www.${host}`];
  return new Set(env.NODE_ENV === 'production' ? hosts.filter((h) => h !== 'localhost' && h !== '127.0.0.1') : hosts);
}

/**
 * Asks Cloudflare whether the widget's token is good, and that it was solved
 * for this form (`action`) on this site (`hostname`), so a token from another
 * site or form cannot be replayed here. Any failure counts as a failed check.
 * Cloudflare's test secrets return placeholder hostnames, so those two checks
 * are skipped for them; test keys give no protection anyway.
 */
export async function verifyTurnstile(
  token: string,
  remoteIp: string | null,
  idempotencyKey: string,
  action: string,
  env: NodeJS.ProcessEnv = process.env,
  fetcher: typeof fetch = fetch
): Promise<boolean> {
  const mode = turnstileMode(env);
  if (mode === 'off') return true;
  if (mode === 'unavailable' || !token || token.length > MAX_TOKEN_LENGTH) return false;

  const secret = env.TURNSTILE_SECRET_KEY ?? '';
  const body = new URLSearchParams({ secret, response: token, idempotency_key: idempotencyKey });
  if (remoteIp) body.set('remoteip', remoteIp);
  try {
    const response = await fetcher(VERIFY_URL, { method: 'POST', body, signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS) });
    if (!response.ok) return false;
    const result = (await response.json()) as { success?: unknown; action?: unknown; hostname?: unknown };
    if (result.success !== true) return false;
    if (TEST_SECRET.test(secret)) return true;
    return result.action === action && typeof result.hostname === 'string' && turnstileHostnames(env).has(result.hostname.toLowerCase());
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
