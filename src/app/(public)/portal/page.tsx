import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { TenantPortalClient } from '@/components/portal/tenant-portal-client';
import { getLandlordIdentity } from '@/lib/documents/store';
import { getAdminDb } from '@/lib/firebase-admin';
import {
  TENANT_SESSIONS_COLLECTION,
  TENANT_SESSION_COOKIE,
  buildTenantPortalView,
  hashPortalSecret,
} from '@/lib/tenant-portal';
import { isTenantPortalOnlinePayEnabled } from '@/lib/tenant-portal-payment';
import type { MaintenanceTicket, MessageLog, Property, Tenant } from '@/lib/types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Tenant Portal · Mwine',
  robots: { index: false, follow: false },
};

export default async function TenantPortalPage() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(TENANT_SESSION_COOKIE)?.value;
  if (!rawToken) {
    redirect('/login?mode=tenant');
  }

  const db = getAdminDb();
  const sessionHash = hashPortalSecret(rawToken, 'session');
  const sessionSnap = await db.collection(TENANT_SESSIONS_COLLECTION).doc(sessionHash).get();
  const session = sessionSnap.data();

  if (!session || Date.now() > Number(session.expiresAtMs || 0)) {
    redirect('/login?mode=tenant');
  }

  const { ownerUid, tenantId } = session as { ownerUid: string; tenantId: string };
  const userRef = db.collection('users').doc(ownerUid);

  const [tenantSnap, ticketsSnap, logsSnap, identity] = await Promise.all([
    userRef.collection('tenants').doc(tenantId).get(),
    userRef.collection('maintenance_tickets').where('tenantId', '==', tenantId).limit(30).get(),
    userRef.collection('messagelogs').where('tenantId', '==', tenantId).limit(40).get(),
    getLandlordIdentity(db, ownerUid),
  ]);

  if (!tenantSnap.exists) {
    redirect('/login?mode=tenant');
  }

  const tenant = { ...(tenantSnap.data() as Tenant), id: tenantSnap.id };
  let property: Property | null = null;
  if (tenant.propertyId) {
    const propSnap = await userRef.collection('properties').doc(tenant.propertyId).get();
    if (propSnap.exists) property = { ...(propSnap.data() as Property), id: propSnap.id };
  }

  const tickets = ticketsSnap.docs.map((d) => ({ ...(d.data() as MaintenanceTicket), id: d.id }));
  const notices = logsSnap.docs.map((d) => ({ ...(d.data() as MessageLog), id: d.id }));

  const view = buildTenantPortalView({
    tenant,
    property,
    tickets,
    notices,
    landlordName: identity.name,
    landlordPhone: identity.contact.phone,
    landlordEmail: identity.contact.email || identity.replyTo || '',
    paymentDetails: identity.payment,
    onlinePayEnabled: isTenantPortalOnlinePayEnabled(),
  });

  return <TenantPortalClient view={view} />;
}
