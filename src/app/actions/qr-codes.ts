'use server';

/**
 * The manager's QR code actions. Each one is a public endpoint, so each checks
 * the caller's ID token and works only inside that account: the UID comes from
 * the token, and codes are found through slots keyed by it.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyIdToken } from '@/lib/server-auth';
import {
  QrCodeError,
  isPropertyId,
  isQrType,
  issueQrCode,
  listQrCodes,
  turnOffPropertyQrCodes,
  turnOffQrCode,
  type ManagerQrCodes,
  type QrCodeFailure,
} from '@/lib/qr/codes';

export type QrCodesResult = { ok: true; view: ManagerQrCodes } | { ok: false; message: string };

const MESSAGES: Record<QrCodeFailure, string> = {
  'not-found': 'We could not find that property.',
  'no-access': 'QR codes come with the Portfolio plan. Choose Portfolio to create or replace codes.',
  'too-many-changes': 'This code has been changed too many times today. Please try again tomorrow.',
};

async function withAccount(
  idToken: unknown,
  propertyId: unknown,
  work: (db: Firestore, uid: string, propertyId: string) => Promise<ManagerQrCodes>
): Promise<QrCodesResult> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, message: 'Please sign in again.' };
  if (!isPropertyId(propertyId)) return { ok: false, message: MESSAGES['not-found'] };

  try {
    return { ok: true, view: await work(getAdminDb(), decoded.uid, propertyId) };
  } catch (error) {
    if (error instanceof QrCodeError) return { ok: false, message: MESSAGES[error.reason] };
    // The error code only: Firestore messages can contain document paths, which hold tokens.
    console.error('[QR] Code action failed:', (error as { code?: unknown })?.code ?? 'unknown');
    return { ok: false, message: 'Something went wrong. Please try again.' };
  }
}

export async function getQrCodes(idToken: string, propertyId: string): Promise<QrCodesResult> {
  return withAccount(idToken, propertyId, (db, uid, id) => listQrCodes(db, uid, id));
}

/** Creates the code, or returns the live one if the property already has it. */
export async function createQrCode(idToken: string, propertyId: string, type: unknown): Promise<QrCodesResult> {
  if (!isQrType(type)) return { ok: false, message: 'Unknown code type.' };
  return withAccount(idToken, propertyId, async (db, uid, id) => {
    await issueQrCode(db, uid, id, type, { replace: false });
    return listQrCodes(db, uid, id);
  });
}

/** Turns off the live code and issues a new one. Printed copies of the old one stop working. */
export async function replaceQrCode(idToken: string, propertyId: string, type: unknown): Promise<QrCodesResult> {
  if (!isQrType(type)) return { ok: false, message: 'Unknown code type.' };
  return withAccount(idToken, propertyId, async (db, uid, id) => {
    await issueQrCode(db, uid, id, type, { replace: true });
    return listQrCodes(db, uid, id);
  });
}

export async function turnOffCode(idToken: string, propertyId: string, type: unknown): Promise<QrCodesResult> {
  if (!isQrType(type)) return { ok: false, message: 'Unknown code type.' };
  return withAccount(idToken, propertyId, async (db, uid, id) => {
    await turnOffQrCode(db, uid, id, type);
    return listQrCodes(db, uid, id);
  });
}

/** Called after a property is deleted, so its printed codes stop working and its slots are cleared. */
export async function turnOffPropertyCodes(idToken: string, propertyId: string): Promise<{ ok: boolean }> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded || !isPropertyId(propertyId)) return { ok: false };
  try {
    await turnOffPropertyQrCodes(getAdminDb(), decoded.uid, propertyId);
    return { ok: true };
  } catch (error) {
    console.error('[QR] Could not turn off codes for a deleted property:', (error as { code?: unknown })?.code ?? 'unknown');
    return { ok: false };
  }
}
