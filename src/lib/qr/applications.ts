/**
 * Server-only. Saves an application sent through an Apply QR code. The code
 * (already resolved from its token) decides the owner and property; nothing
 * the visitor sends can change them.
 *
 * In one transaction: a retry with the same idempotency key returns the first
 * result; the same phone applying for the same property within a day is
 * recorded as a repeat on the first application rather than a new one; and
 * the rate limits are checked and counted.
 */
import { randomInt } from 'crypto';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { QR_DEDUPE } from '@/lib/qr/collections';
import { keyedHash } from '@/lib/qr/protect';
import { holdLimits, type Limit } from '@/lib/qr/rate-limits';
import { APPLICATION_RETENTION_DAYS, QR_RECORD_RETENTION_DAYS, REFERENCE_ALPHABET } from '@/lib/qr/shared';
import type { ApplicationInput } from '@/lib/qr/forms';
import type { ResolvedQrCode } from '@/lib/qr/resolve';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Accepted submissions allowed per visitor address and per code. */
export const APPLY_LIMITS = { perIpHour: 5, perIpDay: 20, perCodeDay: 60 } as const;

export type ApplyOutcome =
  | { status: 'created' | 'duplicate' | 'repeat'; reference: string }
  | { status: 'rate-limited' };

export function newReference(): string {
  let code = '';
  for (let i = 0; i < 5; i++) code += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  return `AST-${code}`;
}

export function applyLimits(ip: string | null, token: string): Limit[] {
  const limits: Limit[] = [{ name: 'apply-code-day', subject: token, window: 'day', max: APPLY_LIMITS.perCodeDay }];
  if (ip) {
    // Shared by every public form, so one address cannot fill several codes.
    limits.push({ name: 'public-ip-hour', subject: ip, window: 'hour', max: APPLY_LIMITS.perIpHour });
    limits.push({ name: 'public-ip-day', subject: ip, window: 'day', max: APPLY_LIMITS.perIpDay });
  }
  return limits;
}

export async function submitApplication(
  db: Firestore,
  code: Pick<ResolvedQrCode, 'token' | 'ownerUid' | 'propertyId' | 'property' | 'view'>,
  input: ApplicationInput,
  ip: string | null,
  now = new Date()
): Promise<ApplyOutcome> {
  const applications = db.collection('users').doc(code.ownerUid).collection('tenant_applications');
  const retryRef = db.collection(QR_DEDUPE).doc(keyedHash('apply-retry', code.token, input.idempotencyKey));
  const phoneRef = db.collection(QR_DEDUPE).doc(keyedHash('apply-phone', code.ownerUid, code.propertyId, input.phoneKey));
  const dedupeExpiry = Timestamp.fromDate(new Date(now.getTime() + QR_RECORD_RETENTION_DAYS * DAY_MS));

  return db.runTransaction(async (tx) => {
    const [retry, phone] = await tx.getAll(retryRef, phoneRef);
    const earlier = retry.data();
    if (earlier?.reference) return { status: 'duplicate', reference: String(earlier.reference) };

    const limits = await holdLimits(db, tx, applyLimits(ip, code.token), now);
    if (limits.exceeded) return { status: 'rate-limited' };

    const recent = phone.data();
    const recentAt = Date.parse(String(recent?.at ?? ''));
    const sameDay = recent?.applicationId && !Number.isNaN(recentAt) && now.getTime() - recentAt < DAY_MS;
    if (sameDay) {
      const firstRef = applications.doc(String(recent.applicationId));
      const first = await tx.get(firstRef);
      if (first.exists) {
        const reference = String(first.data()?.reference ?? recent.reference ?? '');
        limits.take();
        tx.update(firstRef, { repeats: FieldValue.increment(1), lastRepeatAt: now.toISOString() });
        tx.set(retryRef, { reference, applicationId: firstRef.id, expireAt: dedupeExpiry });
        return { status: 'repeat', reference };
      }
    }

    const reference = newReference();
    const ref = applications.doc();
    const at = now.toISOString();
    limits.take();
    tx.create(ref, {
      source: 'qr',
      propertyId: code.propertyId,
      propertyName: code.property.name ?? '',
      qrToken: code.token,
      reference,
      name: input.name,
      phone: input.phoneKey,
      email: input.email,
      desiredUnit: input.desiredUnit,
      moveInDate: input.moveInDate,
      occupants: input.occupants,
      message: input.message,
      waitingList: code.view.type === 'apply' ? code.view.waitingList : false,
      consentAt: at,
      adultConfirmed: true,
      status: 'new',
      createdAt: at,
      updatedAt: at,
      expireAt: Timestamp.fromDate(new Date(now.getTime() + APPLICATION_RETENTION_DAYS * DAY_MS)),
    });
    tx.set(retryRef, { reference, applicationId: ref.id, expireAt: dedupeExpiry });
    tx.set(phoneRef, { reference, applicationId: ref.id, at, expireAt: dedupeExpiry });
    return { status: 'created', reference };
  });
}
