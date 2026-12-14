'use server';

import crypto from 'crypto';
import { getAdminDb } from '@/lib/firebase-admin';
import { escapeHtml } from '@/lib/html';
import { appUrl, renderEmail } from '@/lib/email/layout';
import { phoneKey } from '@/lib/phone';
import { holdLimits } from '@/lib/qr/rate-limits';
import { sendEmail } from '@/lib/resend';
import {
  type AccountAuditEntry,
  type AccountRole,
  type TeamMemberRecord,
} from '@/lib/roles';
import { verifyIdToken } from '@/lib/server-auth';
import { sendSmsMessage } from '@/lib/sms';

const TEAM_MEMBERS_COLLECTION = 'team_members';
const ACCOUNT_AUDIT_COLLECTION = 'account_audit_logs';

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

async function recordAccountAudit(input: Omit<AccountAuditEntry, 'id' | 'createdAt'>): Promise<void> {
  const db = getAdminDb();
  const id = `${input.ownerUid}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  await db.collection(ACCOUNT_AUDIT_COLLECTION).doc(id).set({
    ...input,
    id,
    createdAt: new Date().toISOString(),
  });
}

export async function getTeamSettings(idToken: string): Promise<{
  ok: boolean;
  members: TeamMemberRecord[];
  auditLogs: AccountAuditEntry[];
  message?: string;
}> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, members: [], auditLogs: [], message: 'Please sign in again.' };

  const db = getAdminDb();
  const [membersSnap, auditSnap] = await Promise.all([
    db.collection(TEAM_MEMBERS_COLLECTION).where('ownerUid', '==', decoded.uid).limit(50).get(),
    db.collection(ACCOUNT_AUDIT_COLLECTION).where('ownerUid', '==', decoded.uid).limit(30).get(),
  ]);

  const members = membersSnap.docs
    .map((d) => d.data() as TeamMemberRecord)
    .sort((a, b) => b.invitedAt.localeCompare(a.invitedAt));

  const auditLogs = auditSnap.docs
    .map((d) => d.data() as AccountAuditEntry)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 15);

  return { ok: true, members, auditLogs };
}

export async function inviteTeamMember(
  idToken: string,
  input: {
    name: string;
    email?: string;
    phone?: string;
    role: Exclude<AccountRole, 'owner'>;
    propertyIds?: string[];
  }
): Promise<{ ok: boolean; member?: TeamMemberRecord; message: string }> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, message: 'Please sign in again.' };

  const name = cleanText(input?.name, 80);
  const email = cleanText(input?.email, 120).toLowerCase();
  const normalizedPhone = input?.phone ? phoneKey(input.phone) : '';
  const role = input?.role === 'manager' || input?.role === 'caretaker' ? input.role : null;

  if (name.length < 2) return { ok: false, message: 'Enter the team member’s name.' };
  if (!role) return { ok: false, message: 'Choose Manager or Caretaker.' };
  if (!email && !normalizedPhone) {
    return { ok: false, message: 'Provide an email address or valid phone number to send the invite.' };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, message: 'Enter a valid email address.' };
  }

  const db = getAdminDb();
  const allowed = await db.runTransaction(async (tx) => {
    const limits = await holdLimits(
      db,
      tx,
      [{ name: 'team_invite', subject: decoded.uid, window: 'day', max: 15 }],
      new Date()
    );
    if (limits.exceeded) return false;
    limits.take();
    return true;
  });
  if (!allowed) return { ok: false, message: 'Invite limit reached for today. Please try again tomorrow.' };

  // Verify any scoped propertyIds belong to this owner.
  const rawPropIds = Array.isArray(input?.propertyIds)
    ? Array.from(new Set(input.propertyIds.filter((id): id is string => typeof id === 'string' && /^[\w-]{1,128}$/.test(id))))
    : [];
  let validPropertyIds: string[] = [];
  if (rawPropIds.length > 0) {
    const snaps = await db.getAll(...rawPropIds.map((pid) => db.collection('users').doc(decoded.uid).collection('properties').doc(pid)));
    validPropertyIds = snaps.filter((s) => s.exists).map((s) => s.id);
  }

  const nowIso = new Date().toISOString();
  const memberId = `${decoded.uid}_${crypto.randomBytes(6).toString('hex')}`;
  const member: TeamMemberRecord = {
    id: memberId,
    ownerUid: decoded.uid,
    name,
    email,
    phone: normalizedPhone || '',
    role,
    propertyIds: validPropertyIds,
    status: 'invited',
    invitedAt: nowIso,
    updatedAt: nowIso,
  };

  await db.collection(TEAM_MEMBERS_COLLECTION).doc(memberId).set(member);

  const ownerName = (decoded.name as string | undefined) || decoded.email || 'A property owner';
  const loginLink = `${appUrl()}/login`;
  const roleLabel = role === 'manager' ? 'Manager' : 'Caretaker';

  if (email) {
    await sendEmail({
      to: [email],
      subject: `${ownerName} invited you to Mwine as ${roleLabel}`,
      html: renderEmail({
        eyebrow: 'Team invitation',
        heading: `Join ${ownerName} on Mwine`,
        bodyHtml: `<p style="margin:0 0 14px 0;">Hello ${escapeHtml(name)},</p>
<p style="margin:0 0 18px 0;"><strong>${escapeHtml(ownerName)}</strong> has invited you as a <strong>${roleLabel}</strong> on Mwine.</p>`,
        action: { label: 'Sign in to Mwine', href: loginLink },
      }),
    }).catch(() => {});
  } else if (normalizedPhone) {
    await sendSmsMessage(
      [normalizedPhone],
      `Mwine: ${ownerName} invited you as ${roleLabel}. Open ${loginLink} to get started.`
    ).catch(() => {});
  }

  await recordAccountAudit({
    ownerUid: decoded.uid,
    actorUid: decoded.uid,
    actorName: ownerName,
    action: 'member_invited',
    targetSummary: `Invited ${name} as ${roleLabel}`,
  }).catch(() => {});

  return { ok: true, member, message: `Invitation sent to ${name}.` };
}

export async function removeTeamMember(
  idToken: string,
  memberId: string
): Promise<{ ok: boolean; message: string }> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, message: 'Please sign in again.' };
  if (typeof memberId !== 'string' || !memberId.startsWith(`${decoded.uid}_`)) {
    return { ok: false, message: 'Team member not found.' };
  }

  const db = getAdminDb();
  const ref = db.collection(TEAM_MEMBERS_COLLECTION).doc(memberId);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.ownerUid !== decoded.uid) {
    return { ok: false, message: 'Team member not found.' };
  }

  const removedName = String(snap.data()?.name || 'member');
  await ref.delete();

  await recordAccountAudit({
    ownerUid: decoded.uid,
    actorUid: decoded.uid,
    actorName: (decoded.name as string | undefined) || decoded.email || 'Owner',
    action: 'member_removed',
    targetSummary: `Removed ${removedName}`,
  }).catch(() => {});

  return { ok: true, message: `${removedName} removed from your account.` };
}
