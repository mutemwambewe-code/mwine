import { randomBytes } from 'crypto';
import { after } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { alertNewRequest, defaultAlertDeps } from '@/lib/requests/alerts';
import { newReference } from '@/lib/qr/applications';
import { REPORT_MESSAGES, parseReport, reportUnit } from '@/lib/qr/forms';
import { publicReply, readPublicBody } from '@/lib/qr/http';
import { clientIp, turnstileMode, verifyTurnstile } from '@/lib/qr/protect';
import { submitReport } from '@/lib/qr/reports';
import { resolveQrCode } from '@/lib/qr/resolve';

/**
 * Receives repair requests and complaints from Report QR codes. The token
 * decides the owner and property. A reporter whose phone matches a tenant gets
 * exactly the same answer as one whose phone does not. Nothing here logs what a
 * visitor typed or the token.
 */
export type ReportResponse =
  | { ok: true; reference: string; trackingPath: string }
  | { ok: false; error: 'invalid'; fields: Partial<Record<string, string>> }
  | { ok: false; error: 'inactive' | 'check-failed' | 'rate-limited' | 'unavailable' | 'too-large' | 'failed' };

const reply = (body: ReportResponse, status: number) => publicReply(body, status);

export async function POST(req: Request) {
  const body = await readPublicBody(req);
  if (body === 'too-large') return reply({ ok: false, error: 'too-large' }, 413);
  if (body === 'invalid') return reply({ ok: false, error: 'invalid', fields: {} }, 400);

  // A bot filled the hidden field: answer as if it worked, with a link that leads nowhere, and save nothing.
  if (typeof body.hp === 'string' && body.hp.trim() !== '') {
    return reply({ ok: true, reference: newReference(), trackingPath: `/track/${randomBytes(16).toString('base64url')}` }, 200);
  }

  if (turnstileMode() === 'unavailable') return reply({ ok: false, error: 'unavailable' }, 503);

  const parsed = parseReport(body);
  if (!parsed.ok) return reply({ ok: false, error: 'invalid', fields: parsed.fields }, 400);
  const input = parsed.value;

  try {
    const code = await resolveQrCode(input.token);
    if (!code || code.view.type !== 'report') return reply({ ok: false, error: 'inactive' }, 410);

    const unit = reportUnit(code.view.units, input);
    if (!unit) return reply({ ok: false, error: 'invalid', fields: { unitId: REPORT_MESSAGES.unit } }, 400);

    const ip = clientIp(req.headers);
    if (!(await verifyTurnstile(input.turnstileToken, ip, input.idempotencyKey, 'report'))) {
      return reply({ ok: false, error: 'check-failed' }, 403);
    }

    const outcome = await submitReport(getAdminDb(), code, input, unit, ip);
    if (outcome.status === 'rate-limited') return reply({ ok: false, error: 'rate-limited' }, 429);
    // Saved first; the landlord's alert goes after the answer, and a failed alert loses nothing.
    if (outcome.status === 'created') {
      after(() =>
        alertNewRequest(defaultAlertDeps(), code.ownerUid, {
          type: 'report',
          propertyName: code.property.name ?? '',
          unit: unit.unit,
          kind: input.kind,
          category: input.category,
          urgency: input.urgency,
          reporterName: input.name,
          verified: outcome.verified,
          description: input.description,
          reference: outcome.reference,
        })
      );
    }
    return reply({ ok: true, reference: outcome.reference, trackingPath: `/track/${outcome.trackingToken}` }, 200);
  } catch (error) {
    console.error('[QR] Report not saved:', (error as { code?: unknown })?.code ?? 'unknown');
    return reply({ ok: false, error: 'failed' }, 500);
  }
}
