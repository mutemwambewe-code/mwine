'use server';

import crypto from 'crypto';
import { cookies } from 'next/headers';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminDb, isAdminConfigured } from '@/lib/firebase-admin';
import { phoneKey } from '@/lib/phone';
import { holdLimits } from '@/lib/qr/rate-limits';
import { QR_LIMITS, QR_RECORD_RETENTION_DAYS, categoriesFor } from '@/lib/qr/shared';
import { sendSmsMessage } from '@/lib/sms';
import { findSmsSender } from '@/lib/sms-routing';
import {
  TENANT_OTPS_COLLECTION,
  TENANT_OTP_MAX_ATTEMPTS,
  TENANT_OTP_TTL_MS,
  TENANT_SESSIONS_COLLECTION,
  TENANT_SESSION_COOKIE,
  TENANT_SESSION_TTL_MS,
  hashPortalSecret,
  verifyHashedOtp,
} from '@/lib/tenant-portal';
import type { TicketUrgency } from '@/lib/types';

function otpDocId(normalizedPhone: string): string {
  return hashPortalSecret(normalizedPhone, 'otp-doc');
}

export async function requestTenantOtp(rawPhone: string): Promise<{ ok: boolean; message: string }> {
  const normalized = phoneKey(rawPhone);
  if (!normalized) {
    return { ok: false, message: 'Enter a valid mobile phone number (for example 0977 123 456).' };
  }
  if (!isAdminConfigured()) {
    return {
      ok: false,
      message:
        process.env.NODE_ENV === 'development'
          ? 'Local server setup needed: add FIREBASE_SERVICE_ACCOUNT_KEY to .env.local to test Tenant SMS sign-in.'
          : 'Tenant sign-in is temporarily unavailable. Please try again shortly.',
    };
  }

  const db = getAdminDb();
  const phoneSubject = otpDocId(normalized);
  const allowed = await db.runTransaction(async (tx) => {
    const limits = await holdLimits(
      db,
      tx,
      [
        { name: 'tenant_otp_hr', subject: phoneSubject, window: 'hour', max: 5 },
        { name: 'tenant_otp_day', subject: phoneSubject, window: 'day', max: 12 },
      ],
      new Date()
    );
    if (limits.exceeded) return false;
    limits.take();
    return true;
  });

  if (!allowed) {
    return { ok: false, message: 'Too many code requests. Please wait a little while before trying again.' };
  }

  const match = await findSmsSender(db, normalized);
  if (!match) {
    return {
      ok: false,
      message: 'We could not find a tenancy linked to that phone number. Please contact your landlord so they can add or update your number in Mwine.',
    };
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const now = Date.now();
  await db
    .collection(TENANT_OTPS_COLLECTION)
    .doc(phoneSubject)
    .set({
      ownerUid: match.uid,
      tenantId: match.tenant.id,
      codeHash: hashPortalSecret(code, `otp:${normalized}`),
      attempts: 0,
      expiresAtMs: now + TENANT_OTP_TTL_MS,
      createdAt: new Date(now).toISOString(),
      expireAt: Timestamp.fromMillis(now + QR_RECORD_RETENTION_DAYS * 24 * 60 * 60 * 1000),
    });

  const smsRes = await sendSmsMessage(
    [normalized],
    `Mwine: Your sign-in code is ${code}. It expires in 10 minutes. Do not share this code.`
  );

  if (!smsRes.success) {
    return {
      ok: false,
      message: 'We could not send the SMS code right now. Please try again in a moment.',
    };
  }

  return { ok: true, message: 'We sent a 6-digit code to your phone by SMS.' };
}

export async function verifyTenantOtp(
  rawPhone: string,
  rawCode: string
): Promise<{ ok: boolean; message: string }> {
  const normalized = phoneKey(rawPhone);
  const code = typeof rawCode === 'string' ? rawCode.replace(/\s+/g, '') : '';
  if (!normalized || !/^\d{6}$/.test(code)) {
    return { ok: false, message: 'Enter the 6-digit code sent to your phone.' };
  }
  if (!isAdminConfigured()) {
    return {
      ok: false,
      message:
        process.env.NODE_ENV === 'development'
          ? 'Local server setup needed: add FIREBASE_SERVICE_ACCOUNT_KEY to .env.local to test Tenant SMS sign-in.'
          : 'Tenant sign-in is temporarily unavailable. Please try again shortly.',
    };
  }

  const db = getAdminDb();
  const docId = otpDocId(normalized);
  const otpRef = db.collection(TENANT_OTPS_COLLECTION).doc(docId);

  const outcome = await db.runTransaction(async (tx) => {
    const snap = await tx.get(otpRef);
    if (!snap.exists) return { ok: false as const, reason: 'Request a new sign-in code first.' };
    const data = snap.data()!;
    if (Date.now() > Number(data.expiresAtMs || 0)) {
      tx.delete(otpRef);
      return { ok: false as const, reason: 'That code has expired. Please request a fresh code.' };
    }
    const attempts = Number(data.attempts || 0);
    if (attempts >= TENANT_OTP_MAX_ATTEMPTS) {
      tx.delete(otpRef);
      return { ok: false as const, reason: 'Too many incorrect attempts. Please request a new code.' };
    }
    if (!verifyHashedOtp(code, String(data.codeHash || ''), normalized)) {
      tx.update(otpRef, { attempts: attempts + 1 });
      return { ok: false as const, reason: 'Incorrect code. Please check the SMS and try again.' };
    }

    // Validated: consume the one-time record immediately.
    tx.delete(otpRef);
    return {
      ok: true as const,
      ownerUid: String(data.ownerUid),
      tenantId: String(data.tenantId),
    };
  });

  if (!outcome.ok) {
    return { ok: false, message: outcome.reason };
  }

  const rawSessionToken = crypto.randomBytes(32).toString('base64url');
  const sessionHash = hashPortalSecret(rawSessionToken, 'session');
  const now = Date.now();

  await db.collection(TENANT_SESSIONS_COLLECTION).doc(sessionHash).set({
    ownerUid: outcome.ownerUid,
    tenantId: outcome.tenantId,
    createdAt: new Date(now).toISOString(),
    expiresAtMs: now + TENANT_SESSION_TTL_MS,
    expireAt: Timestamp.fromMillis(now + QR_RECORD_RETENTION_DAYS * 24 * 60 * 60 * 1000),
  });

  const cookieStore = await cookies();
  cookieStore.set(TENANT_SESSION_COOKIE, rawSessionToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(TENANT_SESSION_TTL_MS / 1000),
  });

  return { ok: true, message: 'Signed in.' };
}

export async function signOutTenantPortal(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(TENANT_SESSION_COOKIE)?.value;
  if (token) {
    const sessionHash = hashPortalSecret(token, 'session');
    await getAdminDb().collection(TENANT_SESSIONS_COLLECTION).doc(sessionHash).delete().catch(() => {});
  }
  cookieStore.delete(TENANT_SESSION_COOKIE);
}

export async function submitTenantPortalTicket(input: {
  category: string;
  urgency: TicketUrgency;
  description: string;
}): Promise<{ ok: boolean; message: string }> {
  const cookieStore = await cookies();
  const token = cookieStore.get(TENANT_SESSION_COOKIE)?.value;
  if (!token) return { ok: false, message: 'Please sign in again.' };

  const db = getAdminDb();
  const sessionHash = hashPortalSecret(token, 'session');
  const sessionSnap = await db.collection(TENANT_SESSIONS_COLLECTION).doc(sessionHash).get();
  const session = sessionSnap.data();
  if (!session || Date.now() > Number(session.expiresAtMs || 0)) {
    return { ok: false, message: 'Your session has ended. Please sign in again.' };
  }

  const validCategories = categoriesFor('maintenance');
  const category = validCategories.includes(input?.category) ? input.category : '';
  const urgency: TicketUrgency =
    input?.urgency === 'emergency' || input?.urgency === 'high' || input?.urgency === 'normal'
      ? input.urgency
      : 'normal';
  const description =
    typeof input?.description === 'string'
      ? input.description.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, QR_LIMITS.description)
      : '';

  if (!category) return { ok: false, message: 'Choose a maintenance category.' };
  if (description.length < 5) return { ok: false, message: 'Describe the issue in a few words.' };

  const { ownerUid, tenantId } = session as { ownerUid: string; tenantId: string };
  const allowed = await db.runTransaction(async (tx) => {
    const limits = await holdLimits(
      db,
      tx,
      [{ name: 'portal_ticket', subject: `${ownerUid}:${tenantId}`, window: 'day', max: 10 }],
      new Date()
    );
    if (limits.exceeded) return false;
    limits.take();
    return true;
  });
  if (!allowed) return { ok: false, message: 'You have sent several requests today. Please contact your landlord directly for urgent issues.' };

  const tenantSnap = await db.collection('users').doc(ownerUid).collection('tenants').doc(tenantId).get();
  if (!tenantSnap.exists) return { ok: false, message: 'Tenancy record not found.' };
  const tenant = tenantSnap.data()!;

  const nowIso = new Date().toISOString();
  await db.collection('users').doc(ownerUid).collection('maintenance_tickets').add({
    propertyId: tenant.propertyId || '',
    propertyName: tenant.property || '',
    tenantId,
    kind: 'maintenance',
    category,
    urgency,
    description,
    photos: [],
    status: 'open',
    cost: 0,
    unit: tenant.unit || '',
    ...(tenant.unitId ? { unitId: tenant.unitId } : {}),
    reporterName: tenant.name || '',
    reporterPhone: tenant.phone || '',
    verified: true,
    source: 'manual',
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  return { ok: true, message: 'Maintenance request sent to your landlord.' };
}
