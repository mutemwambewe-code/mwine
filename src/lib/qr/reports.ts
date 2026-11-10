/**
 * Server-only. Saves a repair request or complaint sent through a Report QR
 * code. The code (already resolved from its token) decides the owner and
 * property; nothing the visitor sends can change them.
 *
 * The reporter's phone is compared with this property's tenants only. A match
 * marks the ticket verified and links the tenant; either way the reporter gets
 * the same answer, so the form cannot be used to find out who lives there.
 *
 * In one transaction: a retry with the same idempotency key returns the first
 * result, and the rate limits are checked and counted. A second report from the
 * same phone at the same property within a day is saved as its own ticket and
 * marked `repeatOf` the first. Handing back the first ticket's tracking link
 * instead would let anyone who knows a resident's number see that resident's
 * report.
 */
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { phoneKey } from '@/lib/phone';
import { newReference } from '@/lib/qr/applications';
import { newQrToken } from '@/lib/qr/codes';
import { QR_DEDUPE, QR_TRACKING } from '@/lib/qr/collections';
import { keyedHash } from '@/lib/qr/protect';
import { holdLimits, publicFormLimits, type Limit } from '@/lib/qr/rate-limits';
import { tenantsAtProperty, type ResolvedQrCode } from '@/lib/qr/resolve';
import { QR_RECORD_RETENTION_DAYS } from '@/lib/qr/shared';
import type { ReportInput } from '@/lib/qr/forms';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Accepted reports per code a day. Per-address limits are shared with every public form. */
export const REPORT_LIMITS = { perCodeDay: 60 } as const;

export type ReportOutcome =
  | { status: 'created' | 'duplicate'; reference: string; trackingToken: string; verified: boolean }
  | { status: 'rate-limited' };

export function reportLimits(ip: string | null, token: string): Limit[] {
  return publicFormLimits('report-code-day', token, REPORT_LIMITS.perCodeDay, ip);
}

/** The ID of a tenant at this property whose phone is the reporter's, if any. */
async function matchTenant(
  db: Firestore,
  code: Pick<ResolvedQrCode, 'ownerUid' | 'property'>,
  reporterPhone: string
): Promise<string | null> {
  const tenants = await tenantsAtProperty(db, code.ownerUid, code.property, ['phone', 'propertyId', 'property']);
  return tenants.find((tenant) => phoneKey(tenant.phone) === reporterPhone)?.id ?? null;
}

export async function submitReport(
  db: Firestore,
  code: Pick<ResolvedQrCode, 'token' | 'ownerUid' | 'propertyId' | 'property'>,
  input: ReportInput,
  unit: { unitId?: string; unit: string },
  ip: string | null,
  now = new Date()
): Promise<ReportOutcome> {
  const tickets = db.collection('users').doc(code.ownerUid).collection('maintenance_tickets');
  const retryRef = db.collection(QR_DEDUPE).doc(keyedHash('report-retry', code.token, input.idempotencyKey));
  const phoneRef = db.collection(QR_DEDUPE).doc(keyedHash('report-phone', code.ownerUid, code.propertyId, input.phoneKey));
  const recordExpiry = Timestamp.fromDate(new Date(now.getTime() + QR_RECORD_RETENTION_DAYS * DAY_MS));

  // Read before the transaction: tenants are not changed by it, and a retry should not re-read them.
  const tenantId = await matchTenant(db, code, input.phoneKey);

  return db.runTransaction(async (tx) => {
    const [retry, phone] = await tx.getAll(retryRef, phoneRef);
    const earlier = retry.data();
    if (earlier?.reference && earlier?.trackingToken) {
      return { status: 'duplicate', reference: String(earlier.reference), trackingToken: String(earlier.trackingToken), verified: earlier.verified === true };
    }

    const limits = await holdLimits(db, tx, reportLimits(ip, code.token), now);
    if (limits.exceeded) return { status: 'rate-limited' };

    const recent = phone.data();
    const recentAt = Date.parse(String(recent?.at ?? ''));
    const repeatOf =
      typeof recent?.ticketId === 'string' && !Number.isNaN(recentAt) && now.getTime() - recentAt < DAY_MS ? recent.ticketId : null;

    const reference = newReference();
    const trackingToken = newQrToken();
    const ref = tickets.doc();
    const at = now.toISOString();
    limits.take();
    tx.create(ref, {
      source: 'qr',
      propertyId: code.propertyId,
      propertyName: code.property.name ?? '',
      qrToken: code.token,
      reference,
      trackingToken,
      kind: input.kind,
      category: input.category,
      urgency: input.urgency,
      unit: unit.unit,
      ...(unit.unitId ? { unitId: unit.unitId } : {}),
      description: input.description,
      photos: [],
      reporterName: input.name,
      reporterPhone: input.phoneKey,
      verified: tenantId !== null,
      ...(tenantId ? { tenantId } : {}),
      ...(repeatOf ? { repeatOf } : {}),
      status: 'open',
      cost: 0,
      consentAt: at,
      adultConfirmed: true,
      createdAt: at,
      updatedAt: at,
    });
    tx.create(db.collection(QR_TRACKING).doc(trackingToken), { ownerUid: code.ownerUid, ticketId: ref.id, expireAt: recordExpiry });
    tx.set(retryRef, { reference, trackingToken, ticketId: ref.id, verified: tenantId !== null, expireAt: recordExpiry });
    // Only the first report of the day starts the window, so a run of reports all point at the same first one.
    if (!repeatOf) tx.set(phoneRef, { ticketId: ref.id, at, expireAt: recordExpiry });
    return { status: 'created', reference, trackingToken, verified: tenantId !== null };
  });
}
