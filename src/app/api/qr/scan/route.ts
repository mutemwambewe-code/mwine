import { getAdminDb } from '@/lib/firebase-admin';
import { recordQrScan } from '@/lib/qr/codes';

/**
 * Counts a scan of a printed QR code. The public page calls this from the
 * browser after it loads, so link previews (which do not run scripts) are not
 * counted. The body is the token alone. The answer is always the same empty
 * 204, whether or not the scan counted, and nothing about the visitor is kept.
 */
const NO_CONTENT = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

/** A token is 22 characters; anything much larger is not a scan. */
const MAX_BODY_BYTES = 64;

export async function POST(req: Request) {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (!Number.isFinite(declared) || declared > MAX_BODY_BYTES) return NO_CONTENT();

  try {
    const token = (await req.text()).slice(0, MAX_BODY_BYTES).trim();
    await recordQrScan(getAdminDb(), token);
  } catch (error) {
    // Counting is best effort. Never log the token.
    console.error('[QR] Scan not counted:', (error as { code?: unknown })?.code ?? 'unknown');
  }
  return NO_CONTENT();
}
