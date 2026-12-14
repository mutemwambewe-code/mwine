

import type { LeaseEndPlan } from './lease';

export type Tenant = {
  id: string;
  name: string;
  avatarUrl: string; // Was avatarId
  property: string;
  /** The unit's label, kept for display. */
  unit: string;
  /** The unit's stable ID in the property's unitList. Missing on older tenants. */
  unitId?: string;
  phone: string;
  email: string | '';
  /** Worked out from the balance (src/lib/rent.ts). Older documents may still hold 'Expired', which nothing reads. */
  rentStatus: 'Paid' | 'Pending' | 'Overdue';
  rentAmount: number;
  leaseStartDate: string;
  leaseEndDate: string;
  /** Worked out on every read, never stored: the lease end date has passed. */
  leaseEnded?: boolean;
  /** The landlord's next step once the lease has ended (src/lib/lease.ts). */
  leaseEndPlan?: LeaseEndPlan;
  paymentHistorySummary: string;
  paymentHistory: Payment[];
  nextDueDate?: string;
  propertyId?: string; // Added propertyId
  balance?: number; // Added balance for improved rent tracking
  /** When true, Mwine sends this tenant no automated messages. */
  remindersPaused?: boolean;
  /** When the tenant's first SMS carried the data-rights notice (Data Protection Act, s61(5)). Set by the server. */
  privacyNoticeSentAt?: string;
};

export type Subscription = {
  id: string;
  userId: string;
  status: 'active' | 'past_due' | 'canceled' | 'trialing' | 'incomplete';
  plan: 'basic' | 'pro';
  currentPeriodEnd: string; // ISO Date
  providerId?: string; // Lenco ID
  createdAt: string;
};

export type Payment = {
  id: string;
  userId?: string;
  tenantId?: string;
  propertyId?: string;
  date: string;
  amount: number;
  method: 'Mobile Money' | 'Bank Transfer' | 'Cash';
  status?: 'pending' | 'completed' | 'failed';
  reference?: string; // Lenco Reference or Manual Ref
  /** Who recorded this payment, kept for audit history. */
  recordedByUid?: string;
  recordedByName?: string;
  recordedAt?: string;
};

export type EnrichedPayment = Payment & {
  tenantName: string;
  property: string;
  unit: string;
};

/** One rentable space in a property. See src/lib/units.ts. */
export type PropertyUnit = {
  id: string;
  label: string;
  /** Optional occupant / bed-space capacity (e.g. 2–4 bed spaces in a boarding house room). Billing still counts one unit per room. */
  capacity?: number;
};

export type PropertyType =
  | 'Boarding House'
  | 'Apartment Complex'
  | 'Residential Apartments'
  | 'House'
  | 'Office Building'
  | 'Shopping Complex'
  | 'Warehouse or Industrial'
  | 'Commercial Mixed Use'
  | 'Other';

export type CustomPropertyVocabulary = {
  unitSingular?: string;
  unitPlural?: string;
  occupantSingular?: string;
  occupantPlural?: string;
};

export type Property = {
  id: string;
  name: string;
  location: string;
  /** How many units the property has. Billing counts this; it equals unitList.length when unitList is set. */
  units: number;
  occupied: number;
  type: PropertyType;
  /** The named units. Missing on properties created before units had names. */
  unitList?: PropertyUnit[];
  /** Optional custom unit & occupant wording when type is 'Other'. */
  customVocabulary?: CustomPropertyVocabulary;
  /**
   * A phone number shown on this property's Report page for emergencies. Empty or
   * missing means none is shown (the default).
   */
  emergencyContact?: string;
};

export type OverviewStats = {
  rentCollected: number;
  outstandingRent: number;
  occupancyRate: number;
  collectionRate: number;
  totalTenants: number;
  totalProperties: number;
  totalUnits?: number;
};

export type MessageLog = {
  id: string; // This can be the local temporary ID or the final provider ID
  providerId?: string; // The final ID from the SMS provider (e.g., Africa's Talking)
  tenantId: string;
  tenantName: string;
  message: string;
  date: string;
  method: 'SMS' | 'WhatsApp' | 'Email';
  direction?: 'incoming' | 'outgoing'; // Add direction
  status?: string; // For delivery reports
  /** 'automation' when Mwine sent it on the landlord's behalf. */
  source?: 'manual' | 'automation';
  /** What prompted an automated message, such as 'before_due'. */
  kind?: string;
  /** `${tenantId}|${key}` for automated messages, matching the planner's keys. */
  automationKey?: string;
}

export type Template = {
  id: string;
  title: string;
  content: string;
  category: string;
  status: 'active' | 'trashed';
};

export type Expense = {
  id: string;
  propertyId: string;
  date: string;
  category: 'Maintenance' | 'Utilities' | 'Management' | 'Repair' | 'Other';
  description: string;
  amount: number;
}

export type Invoice = {
  id: string;
  tenantId: string;
  propertyId: string;
  issueDate: string;
  dueDate: string;
  items: { description: string; amount: number }[];
  totalAmount: number;
  status: 'draft' | 'sent' | 'paid' | 'overdue';
  notes?: string;
  tenantName: string;
  propertyName: string;
};

export type InvoiceItem = {
  description: string;
  amount: number;
};

export type Lease = {
  id: string;
  userId: string;
  tenantId: string;
  propertyId: string;
  startDate: string;
  endDate: string;
  rentAmount: number;
  status: 'draft' | 'signed' | 'active' | 'terminated';
  pdfUrl?: string;
  signatureStatus?: 'pending' | 'signed';
};

export type TicketKind = 'maintenance' | 'complaint';
export type TicketUrgency = 'emergency' | 'high' | 'normal';
export type TicketStatus = 'open' | 'in_progress' | 'resolved';

/**
 * users/{uid}/maintenance_tickets/{id}: a maintenance request or complaint.
 * The owner can log one by hand (source 'manual'). Reports from a Report QR code
 * (source 'qr') are created only by the server, and the rules stop the owner
 * changing what the reporter sent.
 */
export type MaintenanceTicket = {
  id: string;
  /** Older tickets carried the owner's ID. The document path already says whose it is. */
  userId?: string;
  propertyId: string;
  /** The property's name when the ticket was made, kept if the property is deleted. */
  propertyName?: string;
  /** Set when the reporter's phone matched a tenant at this property, or by the owner. */
  tenantId?: string;
  kind?: TicketKind;
  /** One of the categories in src/lib/qr/shared.ts for the ticket's kind. */
  category: string;
  urgency?: TicketUrgency;
  description: string;
  /** IDs of the ticket's photos. */
  photos: string[];
  status: TicketStatus;
  cost: number;
  assignedVendorId?: string;
  createdAt: string;
  updatedAt?: string;
  source?: 'qr' | 'manual';
  /** The short reference given to the reporter, such as AST-4F7K2. */
  reference?: string;
  reporterName?: string;
  reporterPhone?: string;
  /** The unit's label, as chosen or typed by the reporter. */
  unit?: string;
  /** The unit's stable ID, when the reporter picked a named unit. */
  unitId?: string;
  /** True only when the server matched the reporter's phone to a tenant at this property. */
  verified?: boolean;
  /** The reporter's status page is /track/{trackingToken}. */
  trackingToken?: string;
  /** The code the report came through. */
  qrToken?: string;
  /** An earlier ticket from the same phone at this property within a day. */
  repeatOf?: string;
  /** When the reporter agreed to the notice on the Report page. */
  consentAt?: string;
  /** The reporter confirmed they are 18 or older. */
  adultConfirmed?: boolean;
};

export type QrCodeType = 'apply' | 'report';

/**
 * qr_codes/{token} (top level): a code printed on a poster. Only the server
 * writes these; an owner can read their own. The token is the document ID, and
 * the only thing printed in the code.
 */
export type QrCode = {
  token: string;
  ownerUid: string;
  propertyId: string;
  type: QrCodeType;
  status: 'active' | 'revoked';
  createdAt: string;
  revokedAt: string | null;
  /** A plain counter: no IP, device or visitor data. */
  scanCount: number;
  lastScannedAt?: string | null;
  /** Set when a code is turned off; a TTL policy deletes the record QR_RECORD_RETENTION_DAYS later. */
  expireAt?: unknown;
};

export type TenantApplicationStatus = 'new' | 'contacted' | 'approved' | 'declined';

/**
 * users/{uid}/tenant_applications/{id}: a rental application from an Apply QR
 * code. Only the server creates these. The owner can change the status (and
 * link the tenant they add), but not what the applicant wrote.
 */
export type TenantApplication = {
  id: string;
  propertyId: string;
  /** The property's name when the application arrived. */
  propertyName: string;
  qrToken: string;
  reference: string;
  name: string;
  phone: string;
  email: string;
  /** The unit or kind of room the applicant wants, in their words. */
  desiredUnit: string;
  moveInDate: string;
  occupants: number;
  message: string;
  /** True when every unit looked occupied, so the applicant joined the waiting list. */
  waitingList: boolean;
  consentAt: string;
  /** The applicant ticked that they are 18 or older. */
  adultConfirmed?: boolean;
  source?: 'qr';
  status: TenantApplicationStatus;
  createdAt: string;
  updatedAt?: string;
  /** The tenant the owner added from this application. */
  tenantId?: string;
  /** The owner's own notes. */
  notes?: string;
  /** How many times the same phone applied again for this property within a day; those are not saved separately. */
  repeats?: number;
  lastRepeatAt?: string;
  /** Firestore deletes the application at this time (a TTL policy), 18 months after it arrived. */
  expireAt?: unknown;
};

export type Vendor = {
  id: string;
  userId: string;
  name: string;
  category: string;
  phone: string;
  email?: string;
  rating?: number;
};

export type TaxReturn = {
  id: string;
  period: string; // e.g., "2026-10"
  grossRent: number;
  taxDue: number;
  vatDue: number;
  status: 'filed';
  filedDate: string;
  reference: string;
};

export type SmartInvoiceRecord = {
  uid: string;
  invoiceId: string;
  status: 'pending' | 'issued' | 'failed' | 'credited';
  cisInvcNo: string;
  totalAmount?: number;
  error?: string | null;
  receipt?: { rcptNo: number; rcptSign: string; sdcId: string; mrcNo: string; qrCodeUrl: string };
};

export type UtilityType = 'Water' | 'Electricity' | 'Garbage' | 'Security' | 'Internet' | 'Other';

export type UtilitySplitMethod =
  | 'landlord'
  | 'equal_occupied_units'
  | 'equal_all_units'
  | 'equal_tenants';

export type UtilityBill = {
  id: string;
  propertyId: string;
  propertyName: string;
  utilityType: UtilityType;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  amount: number;
  dueDate: string;
  status: 'Paid' | 'Pending' | 'Overdue';
  billUrl?: string;
  /** Optional meter or utility account number (e.g. ZESCO meter or LWSC account). */
  meterNumber?: string;
  previousReading?: number;
  currentReading?: number;
  consumption?: number;
  readingUnit?: 'kWh' | 'm³';
  /** How this bill is shared across units or tenants in the property. */
  splitMethod?: UtilitySplitMethod;
  paidDate?: string;
  notes?: string;
};

export interface UserProfile {
  uid: string;
  email: string | null;
  name: string | null;
  phone: string | null;
  role: 'USER' | 'ADMIN';
  trial_start_date: string | null;
  trial_end_date: string | null;
  subscription_status: 'TRIAL' | 'ACTIVE' | 'INACTIVE' | 'CANCELED' | 'PAST_DUE' | null;
  plan: 'monthly' | 'yearly' | null;
  current_period_end: string | null;
  tax_tpin?: string;
  vat_registered?: boolean;
  /** The Terms and Privacy Policy version this account accepted. Written only by the server. */
  legal_consent?: LegalConsent;
  /** When the account holder asked for their account to be deleted. Written only by the server. */
  deletion_requested_at?: string;
}

export type LegalConsent = {
  version: string;
  acceptedAt: string;
  /** Consent to storage with providers outside Zambia (Data Protection Act, s71). */
  transferConsent: boolean;
  source: 'signup' | 'prompt';
};
