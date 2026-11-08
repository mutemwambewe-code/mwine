/**
 * The address a printed QR code opens. Pure, so the server (which builds the
 * links) and the tests agree.
 *
 * A printed code cannot be changed, so it only ever points at a public https
 * site. If NEXT_PUBLIC_APP_URL is missing, local or private, codes use the
 * production address instead of, say, http://localhost:9002.
 */
export const DEFAULT_SITE_ORIGIN = 'https://assetta.site';

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    !host.includes('.') ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^169\.254\./.test(host)
  );
}

/** The site origin printed in codes, such as https://assetta.site. */
export function qrSiteOrigin(raw: string | undefined = process.env.NEXT_PUBLIC_APP_URL): string {
  try {
    const url = new URL((raw ?? '').trim());
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port && !isPrivateHost(url.hostname)) {
      return url.origin;
    }
  } catch {
    // Not a URL: use the production address.
  }
  return DEFAULT_SITE_ORIGIN;
}

export function qrCodeUrl(token: string, origin = qrSiteOrigin()): string {
  return `${origin}/q/${token}`;
}

/** The address without https://, for people to type when they cannot scan. */
export function typedUrl(url: string): string {
  return url.replace(/^https?:\/\//, '');
}

/** The site name a scanner should see on the page, such as assetta.site. */
export function urlHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return new URL(DEFAULT_SITE_ORIGIN).host;
  }
}
