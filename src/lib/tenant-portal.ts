import crypto from 'crypto';
import { calculateRentDetails } from '@/lib/rent';
import { formatUnitReference, propertyVocabulary } from '@/lib/property-vocabulary';
import { sanitizeRentPaymentDetails, type RentPaymentDetails } from '@/lib/rent-payment-details';
import type { MaintenanceTicket, MessageLog, Payment, Property, Tenant } from '@/lib/types';

/**
 * Pure helpers for the Mwine Tenant Portal:
 * - Constant-time OTP hashing & verification
 * - Strict single-tenant view projection (`buildTenantPortalView`) ensuring a
 *   tenant sees ONLY their own balance, payments, receipts, notices, and
 *   maintenance requests—never roommates' balances or landlord finances.
 */

export const TENANT_OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const TENANT_OTP_MAX_ATTEMPTS = 5;
export const TENANT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const TENANT_SESSION_COOKIE = 'mwine_tenant_session';
export const TENANT_OTPS_COLLECTION = 'tenant_otps';
export const TENANT_SESSIONS_COLLECTION = 'tenant_sessions';

export function hashPortalSecret(value: string, salt = ''): string {
  const secret = process.env.PUBLIC_FORM_HASH_SECRET || process.env.FIREBASE_SERVICE_ACCOUNT_KEY || 'mwine-local-dev-salt';
  return crypto.createHmac('sha256', `${secret}:${salt}`).update(value).digest('hex');
}

export function verifyHashedOtp(candidateCode: string, expectedHash: string, phoneKeyStr: string): boolean {
  if (!/^\d{6}$/.test(candidateCode) || !/^[0-9a-f]{64}$/.test(expectedHash)) return false;
  const candidateHash = hashPortalSecret(candidateCode, `otp:${phoneKeyStr}`);
  return crypto.timingSafeEqual(Buffer.from(candidateHash, 'hex'), Buffer.from(expectedHash, 'hex'));
}

export type PortalPaymentItem = {
  id: string;
  date: string;
  amount: number;
  method: Payment['method'];
  reference: string;
};

export type PortalTicketItem = {
  id: string;
  category: string;
  description: string;
  urgency: 'emergency' | 'high' | 'normal';
  status: 'open' | 'in_progress' | 'resolved';
  createdAt: string;
  updatedAt?: string;
};

export type PortalNoticeItem = {
  id: string;
  date: string;
  method: 'SMS' | 'WhatsApp' | 'Email';
  message: string;
};

export type TenantPortalView = {
  tenant: {
    name: string;
    phone: string;
    email: string;
    propertyName: string;
    propertyLocation: string;
    spaceReference: string;
    unitSingular: string;
    occupantSingular: string;
    chargeLabel: string;
    monthlyCharge: number;
    leaseStartDate: string;
    leaseEndDate: string;
  };
  rentSummary: {
    status: 'Paid' | 'Pending' | 'Overdue';
    amountDue: number;
    creditCarryover: number;
    nextDueDate: string;
    latestPayment: PortalPaymentItem | null;
  };
  payments: PortalPaymentItem[];
  tickets: PortalTicketItem[];
  notices: PortalNoticeItem[];
  landlord: {
    name: string;
    phone: string;
    email: string;
    paymentDetails: RentPaymentDetails;
  };
  onlinePayEnabled: boolean;
};

export function buildTenantPortalView(input: {
  tenant: Tenant;
  property?: Pick<Property, 'name' | 'location' | 'type' | 'customVocabulary'> | null;
  tickets: MaintenanceTicket[];
  notices: MessageLog[];
  landlordName: string;
  landlordPhone?: string;
  landlordEmail?: string;
  paymentDetails?: unknown;
  onlinePayEnabled?: boolean;
  today?: Date;
}): TenantPortalView {
  const { tenant, property } = input;
  const vocab = propertyVocabulary(property ?? undefined);
  const rent = calculateRentDetails(tenant, input.today ?? new Date());

  // Strict tenant-ID filter as a defence-in-depth guarantee against cross-tenant leakage.
  const ownPayments: PortalPaymentItem[] = [...(tenant.paymentHistory ?? [])]
    .filter((p) => Number(p.amount) > 0)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((p) => ({
      id: p.id,
      date: p.date,
      amount: Number(p.amount),
      method: p.method,
      reference: p.reference || `REC-${p.id.slice(0, 8).toUpperCase()}`,
    }));

  const ownTickets: PortalTicketItem[] = input.tickets
    .filter((t) => t.tenantId === tenant.id)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map((t) => ({
      id: t.id,
      category: t.category,
      description: t.description,
      urgency: t.urgency ?? 'normal',
      status: t.status,
      createdAt: t.createdAt,
      ...(t.updatedAt ? { updatedAt: t.updatedAt } : {}),
    }));

  const ownNotices: PortalNoticeItem[] = input.notices
    .filter((n) => n.tenantId === tenant.id && n.direction !== 'incoming')
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, 30)
    .map((n) => ({
      id: n.id,
      date: n.date,
      method: n.method,
      message: n.message,
    }));

  return {
    tenant: {
      name: tenant.name,
      phone: tenant.phone,
      email: tenant.email || '',
      propertyName: property?.name || tenant.property,
      propertyLocation: property?.location || '',
      spaceReference: formatUnitReference(String(tenant.unit ?? ''), vocab),
      unitSingular: vocab.unitSingular,
      occupantSingular: vocab.occupantSingular,
      chargeLabel: vocab.chargeLabel,
      monthlyCharge: Number(tenant.rentAmount) || 0,
      leaseStartDate: tenant.leaseStartDate,
      leaseEndDate: tenant.leaseEndDate,
    },
    rentSummary: {
      status: rent.rentStatus,
      amountDue: Math.max(0, rent.balance),
      creditCarryover: rent.balance < 0 ? Math.abs(rent.balance) : 0,
      nextDueDate: rent.nextDueDate,
      latestPayment: ownPayments[0] ?? null,
    },
    payments: ownPayments,
    tickets: ownTickets,
    notices: ownNotices,
    landlord: {
      name: input.landlordName || 'Your landlord',
      phone: input.landlordPhone || '',
      email: input.landlordEmail || '',
      paymentDetails: sanitizeRentPaymentDetails(input.paymentDetails),
    },
    onlinePayEnabled: Boolean(input.onlinePayEnabled),
  };
}
