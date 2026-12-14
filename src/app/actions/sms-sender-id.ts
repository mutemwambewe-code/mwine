'use server';

import { getAdminDb } from '@/lib/firebase-admin';
import { escapeHtml } from '@/lib/html';
import { EMAIL_COLORS, emailParagraphs, renderEmail } from '@/lib/email/layout';
import { COMPANY } from '@/lib/legal/company';
import { planIncludes } from '@/lib/pricing';
import { holdLimits } from '@/lib/qr/rate-limits';
import { sendEmail } from '@/lib/resend';
import { verifyIdToken } from '@/lib/server-auth';
import {
  DEFAULT_DISPLAY_SENDER_ID,
  validateSenderIdName,
  type SenderIdRequestRecord,
} from '@/lib/sms-sender-id';
import { planAccess } from '@/lib/subscription-access';
import { billingProfileRef } from '@/lib/usage';

const SENDER_ID_REQUESTS_COLLECTION = 'sender_id_requests';
const SMS_QUEUE_COLLECTION = 'sms_queue';

function cleanField(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export async function getSmsSenderSettings(idToken: string): Promise<{
  ok: boolean;
  canRequest: boolean;
  activeSenderId: string;
  request: SenderIdRequestRecord | null;
  queuedCount: number;
  message?: string;
}> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded) {
    return {
      ok: false,
      canRequest: false,
      activeSenderId: DEFAULT_DISPLAY_SENDER_ID,
      request: null,
      queuedCount: 0,
      message: 'Please sign in again.',
    };
  }

  const db = getAdminDb();
  const [userSnap, billingSnap, reqSnap, queueSnap] = await Promise.all([
    db.collection('users').doc(decoded.uid).get(),
    billingProfileRef(db, decoded.uid).get(),
    db.collection(SENDER_ID_REQUESTS_COLLECTION).doc(decoded.uid).get(),
    db.collection(SMS_QUEUE_COLLECTION).where('uid', '==', decoded.uid).where('status', '==', 'queued').count().get(),
  ]);

  const access = planAccess(userSnap.data(), billingSnap.data()?.tier);
  const canRequest = planIncludes(access, 'customSenderId');
  const request = reqSnap.exists ? (reqSnap.data() as SenderIdRequestRecord) : null;
  const activeSenderId =
    request?.status === 'approved' && request.approvedSenderId
      ? request.approvedSenderId
      : process.env.AFRICASTALKING_SENDER_ID || DEFAULT_DISPLAY_SENDER_ID;

  return {
    ok: true,
    canRequest,
    activeSenderId,
    request,
    queuedCount: queueSnap.data().count,
  };
}

export async function submitSenderIdRequest(
  idToken: string,
  input: {
    requestedName: string;
    businessName: string;
    pacraNumber: string;
    justification: string;
    documentConfirmation: boolean;
  }
): Promise<{ ok: boolean; request?: SenderIdRequestRecord; message: string }> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, message: 'Please sign in again.' };

  const check = validateSenderIdName(input?.requestedName);
  if (!check.ok) return { ok: false, message: check.error };

  const businessName = cleanField(input?.businessName, 120);
  const pacraNumber = cleanField(input?.pacraNumber, 60);
  const justification = cleanField(input?.justification, 600);

  if (businessName.length < 2) return { ok: false, message: 'Enter your registered business name.' };
  if (pacraNumber.length < 3) return { ok: false, message: 'Enter your PACRA registration number.' };
  if (justification.length < 10) {
    return { ok: false, message: 'Briefly explain how your business links to this sender name.' };
  }
  if (!input?.documentConfirmation) {
    return {
      ok: false,
      message: 'Confirm that you have your PACRA certificate and signed letterhead ready for carrier review.',
    };
  }

  const db = getAdminDb();
  const [userSnap, billingSnap] = await Promise.all([
    db.collection('users').doc(decoded.uid).get(),
    billingProfileRef(db, decoded.uid).get(),
  ]);

  const access = planAccess(userSnap.data(), billingSnap.data()?.tier);
  if (!planIncludes(access, 'customSenderId')) {
    return { ok: false, message: 'Custom SMS sender names are available on Mwine Pro and Portfolio plans.' };
  }

  const withinLimit = await db.runTransaction(async (tx) => {
    const limits = await holdLimits(
      db,
      tx,
      [{ name: 'sender_id_req', subject: decoded.uid, window: 'day', max: 3 }],
      new Date()
    );
    if (limits.exceeded) return false;
    limits.take();
    return true;
  });
  if (!withinLimit) {
    return { ok: false, message: 'You have updated your sender ID request several times today. Try again tomorrow.' };
  }

  const nowIso = new Date().toISOString();
  const existing = await db.collection(SENDER_ID_REQUESTS_COLLECTION).doc(decoded.uid).get();
  const prevApproved = existing.exists ? (existing.data() as SenderIdRequestRecord).approvedSenderId : null;

  const record: SenderIdRequestRecord = {
    uid: decoded.uid,
    requestedName: check.cleaned,
    ...(prevApproved ? { approvedSenderId: prevApproved } : {}),
    businessName,
    pacraNumber,
    justification,
    documentConfirmation: true,
    status: 'submitted',
    createdAt: existing.exists ? (existing.data()?.createdAt ?? nowIso) : nowIso,
    updatedAt: nowIso,
  };

  await db.collection(SENDER_ID_REQUESTS_COLLECTION).doc(decoded.uid).set(record);

  // Notify founder to coordinate document collection and Africa's Talking submission across MTN, Airtel, Zamtel.
  const ownerEmail = decoded.email || userSnap.data()?.email || '';
  await sendEmail({
    to: [COMPANY.email],
    subject: `[Sender ID Request] "${check.cleaned}" from ${businessName}`,
    html: renderEmail({
      eyebrow: 'Custom SMS Sender ID',
      heading: `Request for "${check.cleaned}"`,
      bodyHtml: `<p style="margin:0 0 6px 0;"><strong>Account UID:</strong> ${escapeHtml(decoded.uid)}</p>
<p style="margin:0 0 6px 0;"><strong>Owner email:</strong> ${escapeHtml(ownerEmail || 'Not set')}</p>
<p style="margin:0 0 6px 0;"><strong>Business name:</strong> ${escapeHtml(businessName)}</p>
<p style="margin:0 0 14px 0;"><strong>PACRA number:</strong> ${escapeHtml(pacraNumber)}</p>
<div style="background:${EMAIL_COLORS.panel};border:1px solid ${EMAIL_COLORS.line};border-radius:12px;padding:14px 16px;">${emailParagraphs(justification)}</div>`,
    }),
    ...(ownerEmail ? { replyTo: ownerEmail } : {}),
  }).catch(() => {});

  return {
    ok: true,
    request: record,
    message: 'Request submitted. Messages continue using the default sender until carrier approval completes.',
  };
}
