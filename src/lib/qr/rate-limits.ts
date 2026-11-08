/**
 * Server-only. Firestore counters for public forms, kept in rate_limits under
 * salted-hash IDs, so no address or token is stored as it is. Used inside a
 * transaction: read every counter first, then add to them only if the
 * submission goes ahead.
 */
import { FieldValue, Timestamp, type DocumentReference, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { RATE_LIMITS } from '@/lib/qr/collections';
import { QR_RECORD_RETENTION_DAYS } from '@/lib/qr/shared';
import { keyedHash } from '@/lib/qr/protect';

const DAY_MS = 24 * 60 * 60 * 1000;

export type Limit = { name: string; subject: string; window: 'hour' | 'day'; max: number };

export type HeldLimits = { exceeded: boolean; take: () => void };

function windowKey(window: 'hour' | 'day', now: Date): string {
  return now.toISOString().slice(0, window === 'hour' ? 13 : 10);
}

export async function holdLimits(db: Firestore, tx: Transaction, limits: Limit[], now: Date): Promise<HeldLimits> {
  const refs: DocumentReference[] = limits.map((limit) =>
    db.collection(RATE_LIMITS).doc(keyedHash('rate', limit.name, limit.subject, windowKey(limit.window, now)))
  );
  const snapshots = refs.length ? await tx.getAll(...refs) : [];
  const exceeded = snapshots.some((snapshot, index) => (Number(snapshot.data()?.count) || 0) >= limits[index].max);
  const expireAt = Timestamp.fromDate(new Date(now.getTime() + QR_RECORD_RETENTION_DAYS * DAY_MS));
  return {
    exceeded,
    take: () => refs.forEach((ref) => tx.set(ref, { count: FieldValue.increment(1), expireAt }, { merge: true })),
  };
}

/** Per visitor address, shared by every public form, so one address cannot fill several codes. */
export const PUBLIC_IP_LIMITS = { perHour: 5, perDay: 20 } as const;

/** A daily cap for one code, plus the shared per-address limits when the address is known. */
export function publicFormLimits(codeLimit: string, token: string, perCodeDay: number, ip: string | null): Limit[] {
  const limits: Limit[] = [{ name: codeLimit, subject: token, window: 'day', max: perCodeDay }];
  if (ip) {
    limits.push({ name: 'public-ip-hour', subject: ip, window: 'hour', max: PUBLIC_IP_LIMITS.perHour });
    limits.push({ name: 'public-ip-day', subject: ip, window: 'day', max: PUBLIC_IP_LIMITS.perDay });
  }
  return limits;
}
