/**
 * Server-only. Creates, replaces and turns off a property's QR codes, and
 * counts scans. Callers verify who is asking; everything here takes the UID
 * from them and never from a request.
 *
 * Each property has at most one live code per type. Every change runs in a
 * transaction on that slot's document (qr_slots), which also counts how many
 * codes the slot has been given today.
 */
import { randomBytes } from 'crypto';
import { FieldValue, Timestamp, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import { billingProfileRef } from '@/lib/usage';
import { hasQrAccess } from '@/lib/qr/access';
import { QR_CODES, QR_SLOTS } from '@/lib/qr/collections';
import { qrCodeUrl } from '@/lib/qr/links';
import { QR_RECORD_RETENTION_DAYS, QR_TYPES, isPublicToken } from '@/lib/qr/shared';
import type { QrCodeType } from '@/lib/types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** New codes a property can get per type each day (Lusaka time). Stops a script filling the database. */
export const QR_CHANGES_PER_DAY = 10;

/** Scans counted per code each hour. Beyond this, scans are ignored rather than written. */
export const SCANS_COUNTED_PER_HOUR = 60;

/** Firestore auto-IDs, and nothing that could become a path. */
const PROPERTY_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function isPropertyId(value: unknown): value is string {
  return typeof value === 'string' && PROPERTY_ID_PATTERN.test(value);
}

export function isQrType(value: unknown): value is QrCodeType {
  return typeof value === 'string' && (QR_TYPES as readonly string[]).includes(value);
}

/** What the manager's screen shows for a live code. */
export type ManagerQrCode = {
  token: string;
  type: QrCodeType;
  url: string;
  createdAt: string;
  scanCount: number;
  lastScannedAt: string | null;
};

export type ManagerQrCodes = {
  /** Whether the plan allows creating or replacing codes. Turning a code off is always allowed. */
  canIssue: boolean;
  codes: Record<QrCodeType, ManagerQrCode | null>;
};

export type QrCodeFailure = 'not-found' | 'no-access' | 'too-many-changes';

export class QrCodeError extends Error {
  constructor(readonly reason: QrCodeFailure) {
    super(reason);
    this.name = 'QrCodeError';
  }
}

function lusakaDay(date: Date): string {
  return date.toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });
}

/** 128 random bits as 22 base64url characters: the only thing a printed code contains. */
export function newQrToken(): string {
  const token = randomBytes(16).toString('base64url');
  if (!isPublicToken(token)) throw new Error('Unexpected token format');
  return token;
}

const propertyRef = (db: Firestore, uid: string, propertyId: string) =>
  db.collection('users').doc(uid).collection('properties').doc(propertyId);
const slotRef = (db: Firestore, uid: string, propertyId: string, type: QrCodeType) =>
  db.collection(QR_SLOTS).doc(`${uid}:${propertyId}:${type}`);
const codeRef = (db: Firestore, token: string) => db.collection(QR_CODES).doc(token);

function slotToken(slot: DocumentData | undefined): string | null {
  return isPublicToken(slot?.token) ? slot.token : null;
}

function isLiveCodeFor(code: DocumentData | undefined, uid: string, propertyId: string, type: QrCodeType): boolean {
  return code?.status === 'active' && code.ownerUid === uid && code.propertyId === propertyId && code.type === type;
}

/** A turned-off code is kept a while (its scan count is history), then deleted by the TTL policy. */
function turnedOffFields(now: Date) {
  return {
    status: 'revoked',
    revokedAt: now.toISOString(),
    expireAt: Timestamp.fromDate(new Date(now.getTime() + QR_RECORD_RETENTION_DAYS * DAY_MS)),
  };
}

async function canIssue(db: Firestore, uid: string, now: Date): Promise<boolean> {
  const [profile, billing] = await Promise.all([db.collection('users').doc(uid).get(), billingProfileRef(db, uid).get()]);
  return hasQrAccess(profile.data(), billing.data()?.tier, now);
}

function managerCode(type: QrCodeType, token: string, code: DocumentData): ManagerQrCode {
  return {
    token,
    type,
    url: qrCodeUrl(token),
    createdAt: typeof code.createdAt === 'string' ? code.createdAt : '',
    scanCount: Number.isFinite(code.scanCount) ? Number(code.scanCount) : 0,
    lastScannedAt: typeof code.lastScannedAt === 'string' ? code.lastScannedAt : null,
  };
}

export async function listQrCodes(db: Firestore, uid: string, propertyId: string, now = new Date()): Promise<ManagerQrCodes> {
  const [property, slots, issue] = await Promise.all([
    propertyRef(db, uid, propertyId).get(),
    db.getAll(...QR_TYPES.map((type) => slotRef(db, uid, propertyId, type))),
    canIssue(db, uid, now),
  ]);
  if (!property.exists) throw new QrCodeError('not-found');

  const tokens = slots.map((slot) => slotToken(slot.data()));
  const wanted = tokens.filter((token): token is string => token !== null);
  const found = wanted.length ? await db.getAll(...wanted.map((token) => codeRef(db, token))) : [];
  const byToken = new Map(found.map((snapshot) => [snapshot.id, snapshot.data()]));

  const codes = { apply: null, report: null } as ManagerQrCodes['codes'];
  QR_TYPES.forEach((type, index) => {
    const token = tokens[index];
    const code = token ? byToken.get(token) : undefined;
    if (token && code && isLiveCodeFor(code, uid, propertyId, type)) codes[type] = managerCode(type, token, code);
  });
  return { canIssue: issue, codes };
}

/**
 * Gives the property a live code of this type. With `replace`, a live code is
 * turned off and a new one takes its place, so printed copies stop working;
 * without it, an existing live code is kept.
 */
export async function issueQrCode(
  db: Firestore,
  uid: string,
  propertyId: string,
  type: QrCodeType,
  { replace }: { replace: boolean },
  now = new Date()
): Promise<void> {
  if (!(await canIssue(db, uid, now))) throw new QrCodeError('no-access');

  await db.runTransaction(async (tx) => {
    const [property, slot] = await tx.getAll(propertyRef(db, uid, propertyId), slotRef(db, uid, propertyId, type));
    if (!property.exists) throw new QrCodeError('not-found');

    const slotData = slot.data();
    const currentToken = slotToken(slotData);
    const current = currentToken ? await tx.get(codeRef(db, currentToken)) : null;
    const live = current !== null && isLiveCodeFor(current.data(), uid, propertyId, type);
    if (live && !replace) return;

    const today = lusakaDay(now);
    const changesToday = slotData?.changeDay === today ? Number(slotData.changesToday) || 0 : 0;
    if (changesToday >= QR_CHANGES_PER_DAY) throw new QrCodeError('too-many-changes');

    const token = newQrToken();
    if (live && current) tx.update(current.ref, turnedOffFields(now));
    tx.create(codeRef(db, token), {
      token,
      ownerUid: uid,
      propertyId,
      type,
      status: 'active',
      createdAt: now.toISOString(),
      revokedAt: null,
      scanCount: 0,
    });
    tx.set(slot.ref, {
      ownerUid: uid,
      propertyId,
      type,
      token,
      changeDay: today,
      changesToday: changesToday + 1,
      updatedAt: now.toISOString(),
    });
  });
}

/**
 * Turns off the property's live code of this type. Allowed on any plan. With
 * `forget`, the slot is deleted too (used when the property itself is deleted).
 */
export async function turnOffQrCode(
  db: Firestore,
  uid: string,
  propertyId: string,
  type: QrCodeType,
  { forget = false }: { forget?: boolean } = {},
  now = new Date()
): Promise<void> {
  await db.runTransaction(async (tx) => {
    const slot = await tx.get(slotRef(db, uid, propertyId, type));
    if (!slot.exists) return;
    const token = slotToken(slot.data());
    const current = token ? await tx.get(codeRef(db, token)) : null;
    if (current && isLiveCodeFor(current.data(), uid, propertyId, type)) tx.update(current.ref, turnedOffFields(now));
    if (forget) tx.delete(slot.ref);
    else tx.update(slot.ref, { token: null, updatedAt: now.toISOString() });
  });
}

/** Turns off every code for a property, for when it is deleted. */
export async function turnOffPropertyQrCodes(db: Firestore, uid: string, propertyId: string, now = new Date()): Promise<void> {
  await Promise.all(QR_TYPES.map((type) => turnOffQrCode(db, uid, propertyId, type, { forget: true }, now)));
}

/**
 * Counts one scan of a live code. Best effort: a plain counter with no visitor
 * data, at most SCANS_COUNTED_PER_HOUR an hour, so repeated requests cannot
 * turn into unlimited writes. Returns whether the scan was counted.
 */
export async function recordQrScan(db: Firestore, token: unknown, now = new Date()): Promise<boolean> {
  if (!isPublicToken(token)) return false;
  const ref = codeRef(db, token);
  const code = (await ref.get()).data();
  if (code?.status !== 'active') return false;

  const hour = now.toISOString().slice(0, 13);
  const sameHour = code.scanHour === hour;
  const countedThisHour = sameHour ? Number(code.scanHourCount) || 0 : 0;
  if (countedThisHour >= SCANS_COUNTED_PER_HOUR) return false;

  await ref.update({
    scanCount: FieldValue.increment(1),
    lastScannedAt: now.toISOString(),
    scanHour: hour,
    scanHourCount: sameHour ? FieldValue.increment(1) : 1,
  });
  return true;
}
