/**
 * Server-only. Shared handling for public form routes: a capped JSON body and
 * uncached JSON answers.
 */
export const MAX_PUBLIC_BODY_BYTES = 8 * 1024;

export function publicReply(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

/** The request's JSON object, 'too-large' past the cap, or 'invalid' for anything else. */
export async function readPublicBody(req: Request): Promise<Record<string, unknown> | 'too-large' | 'invalid'> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (!Number.isFinite(declared) || declared > MAX_PUBLIC_BODY_BYTES) return 'too-large';
  try {
    const raw = await req.text();
    if (raw.length > MAX_PUBLIC_BODY_BYTES) return 'too-large';
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : 'invalid';
  } catch {
    return 'invalid';
  }
}
