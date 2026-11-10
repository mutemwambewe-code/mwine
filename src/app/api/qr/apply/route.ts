import { after } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { alertNewRequest, defaultAlertDeps } from '@/lib/requests/alerts';
import { newReference, submitApplication } from '@/lib/qr/applications';
import { parseApplication } from '@/lib/qr/forms';
import { publicReply, readPublicBody } from '@/lib/qr/http';
import { clientIp, turnstileMode, verifyTurnstile } from '@/lib/qr/protect';
import { resolveQrCode } from '@/lib/qr/resolve';

/**
 * Receives applications from Apply QR codes. The token decides the owner and
 * property. Every answer is JSON with `ok`, and nothing here logs what a
 * visitor typed or the token.
 */
export type ApplyResponse =
  | { ok: true; reference: string }
  | { ok: false; error: 'invalid'; fields: Partial<Record<string, string>> }
  | { ok: false; error: 'inactive' | 'check-failed' | 'rate-limited' | 'unavailable' | 'too-large' | 'failed' };

const reply = (body: ApplyResponse, status: number) => publicReply(body, status);

export async function POST(req: Request) {
  const body = await readPublicBody(req);
  if (body === 'too-large') return reply({ ok: false, error: 'too-large' }, 413);
  if (body === 'invalid') return reply({ ok: false, error: 'invalid', fields: {} }, 400);

  // A bot filled the hidden field: answer as if it worked, and save nothing.
  if (typeof body.hp === 'string' && body.hp.trim() !== '') return reply({ ok: true, reference: newReference() }, 200);

  if (turnstileMode() === 'unavailable') return reply({ ok: false, error: 'unavailable' }, 503);

  const parsed = parseApplication(body);
  if (!parsed.ok) return reply({ ok: false, error: 'invalid', fields: parsed.fields }, 400);
  const input = parsed.value;

  try {
    const code = await resolveQrCode(input.token);
    if (!code || code.view.type !== 'apply') return reply({ ok: false, error: 'inactive' }, 410);

    const ip = clientIp(req.headers);
    if (!(await verifyTurnstile(input.turnstileToken, ip, input.idempotencyKey, 'apply'))) {
      return reply({ ok: false, error: 'check-failed' }, 403);
    }

    const outcome = await submitApplication(getAdminDb(), code, input, ip);
    if (outcome.status === 'rate-limited') return reply({ ok: false, error: 'rate-limited' }, 429);
    // Saved first; the landlord's alert goes after the answer, and a failed alert loses nothing.
    if (outcome.status === 'created') {
      const view = code.view;
      after(() =>
        alertNewRequest(defaultAlertDeps(), code.ownerUid, {
          type: 'application',
          propertyName: code.property.name ?? '',
          name: input.name,
          waitingList: view.type === 'apply' && view.waitingList,
          desiredUnit: input.desiredUnit,
          moveInDate: input.moveInDate,
          occupants: input.occupants,
          reference: outcome.reference,
        })
      );
    }
    return reply({ ok: true, reference: outcome.reference }, 200);
  } catch (error) {
    console.error('[QR] Application not saved:', (error as { code?: unknown })?.code ?? 'unknown');
    return reply({ ok: false, error: 'failed' }, 500);
  }
}
