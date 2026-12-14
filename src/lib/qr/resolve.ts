/**
 * Server-only. Turns a token from a public URL into what the public pages may
 * show. A missing, malformed, revoked or paused code, or a deleted property,
 * all come back as null, so every inactive case looks the same to a visitor.
 *
 * Only the `view` objects may reach a page or a client component. The owner's
 * UID and the property ID stay on the server.
 */
import type { Firestore, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { phoneKey } from '@/lib/phone';
import { billingProfileRef } from '@/lib/usage';
import { acceptsSubmissions } from '@/lib/qr/access';
import { QR_CODES, QR_TRACKING } from '@/lib/qr/collections';
import { TICKET_STATUSES, isPublicToken } from '@/lib/qr/shared';
import { occupiedUnitCount, propertyUnits } from '@/lib/units';
import { cleanCustomVocabulary } from '@/lib/property-vocabulary';
import type { PublicProperty, PublicQrView, PublicTrackingView } from '@/lib/qr/public-view';
import type { Property, QrCodeType, Tenant, TicketStatus } from '@/lib/types';

export type ResolvedQrCode = {
  token: string;
  type: QrCodeType;
  /** Server-only. */
  ownerUid: string;
  /** Server-only. */
  propertyId: string;
  /** Server-only: the full property record. */
  property: Property;
  /** Safe to render. */
  view: PublicQrView;
};

/** Owner-entered text, trimmed and capped before it reaches a public page. */
function publicText(value: unknown, max = 120): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function publicProperty(property: Property): PublicProperty {
  const customVocabulary = cleanCustomVocabulary(property.customVocabulary);
  return {
    name: publicText(property.name) || 'This property',
    location: publicText(property.location),
    type: publicText(property.type, 40),
    ...(customVocabulary ? { customVocabulary } : {}),
  };
}

export async function resolveQrCode(token: unknown, db: Firestore = getAdminDb()): Promise<ResolvedQrCode | null> {
  if (!isPublicToken(token)) return null;

  const code = (await db.collection(QR_CODES).doc(token).get()).data();
  if (!code || code.status !== 'active') return null;
  const { ownerUid, propertyId, type } = code;
  if (typeof ownerUid !== 'string' || typeof propertyId !== 'string') return null;
  if (type !== 'apply' && type !== 'report') return null;

  const userRef = db.collection('users').doc(ownerUid);
  const [propertySnapshot, profileSnapshot, billingSnapshot] = await Promise.all([
    userRef.collection('properties').doc(propertyId).get(),
    userRef.get(),
    billingProfileRef(db, ownerUid).get(),
  ]);
  if (!propertySnapshot.exists || !profileSnapshot.exists) return null;
  if (!acceptsSubmissions(type, profileSnapshot.data(), billingSnapshot.data()?.tier)) return null;

  const property = { ...propertySnapshot.data(), id: propertySnapshot.id } as Property;
  const base = { token, type, ownerUid, propertyId, property };

  if (type === 'report') {
    const units = propertyUnits(property)?.map(({ id, label }) => ({ id, label: publicText(label, 40) })) ?? null;
    return {
      ...base,
      view: {
        type,
        property: publicProperty(property),
        units,
        controllerName: publicText(profileSnapshot.data()?.name, 80),
        // Off unless the owner chose to publish a number for this property.
        emergencyPhone: phoneKey(property.emergencyContact) || null,
      },
    };
  }

  return {
    ...base,
    view: {
      type,
      property: publicProperty(property),
      waitingList: await looksFull(db, ownerUid, property),
      controllerName: publicText(profileSnapshot.data()?.name, 80),
    },
  };
}

/**
 * Whether every unit looks occupied, so the Apply page invites people to join
 * the waiting list. Reads only this property's tenants: by property ID, and by
 * name for older tenants saved before they carried the ID.
 */
async function looksFull(db: Firestore, ownerUid: string, property: Property): Promise<boolean> {
  const units = Number(property.units);
  if (!Number.isInteger(units) || units <= 0) return false;
  const tenants = await tenantsAtProperty(db, ownerUid, property, ['propertyId', 'property', 'unit', 'unitId']);
  return occupiedUnitCount(property, tenants) >= units;
}

/**
 * The given fields of this property's tenants only: by property ID, and by
 * name for older tenants saved before they carried the ID. Never a scan of
 * every tenant.
 */
export async function tenantsAtProperty(db: Firestore, ownerUid: string, property: Property, fields: string[]): Promise<Tenant[]> {
  const tenants = db.collection('users').doc(ownerUid).collection('tenants');
  const [byId, byName] = await Promise.all([
    tenants.where('propertyId', '==', property.id).select(...fields).get(),
    property.name ? tenants.where('property', '==', property.name).select(...fields).get() : null,
  ]);

  const found = new Map<string, Tenant>();
  for (const doc of [...byId.docs, ...(byName?.docs ?? [])]) {
    const tenant = { ...doc.data(), id: doc.id } as Tenant;
    // A name match counts only for tenants without a property ID, or with this one.
    if (!tenant.propertyId || tenant.propertyId === property.id) found.set(doc.id, tenant);
  }
  return [...found.values()];
}

function hasExpired(expireAt: unknown, now: Date): boolean {
  const date = (expireAt as Timestamp | undefined)?.toDate?.();
  return date instanceof Date && date.getTime() <= now.getTime();
}

/**
 * The status page behind /track/{token}: reference, category, status and last
 * update only. Never the reporter's name, phone, description or photos.
 */
export async function resolveTrackingToken(
  token: unknown,
  db: Firestore = getAdminDb(),
  now = new Date()
): Promise<PublicTrackingView | null> {
  if (!isPublicToken(token)) return null;

  const link = (await db.collection(QR_TRACKING).doc(token).get()).data();
  if (!link || typeof link.ownerUid !== 'string' || typeof link.ticketId !== 'string') return null;
  // TTL deletion can run a day or more after expiry, so check the date here too.
  if (hasExpired(link.expireAt, now)) return null;

  const ticket = (
    await db.collection('users').doc(link.ownerUid).collection('maintenance_tickets').doc(link.ticketId).get()
  ).data();
  if (!ticket || ticket.trackingToken !== token) return null;

  const status = TICKET_STATUSES.includes(ticket.status) ? (ticket.status as TicketStatus) : 'open';
  return {
    reference: publicText(ticket.reference, 20),
    category: publicText(ticket.category, 60),
    status,
    updatedAt: publicText(ticket.updatedAt || ticket.createdAt, 40),
  };
}
