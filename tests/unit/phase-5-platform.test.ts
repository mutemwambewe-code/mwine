import { describe, expect, test } from 'bun:test';
import { buildPortfolioSpreadsheetRows } from '@/lib/spreadsheet-export';
import {
  contrastAgainstWhite,
  ensureReadableAccentColor,
  isValidLogoDataUrl,
  sanitizeInvoiceBranding,
} from '@/lib/invoice-branding';
import { isTransientSmsOutage, validateSenderIdName } from '@/lib/sms-sender-id';
import { canAccessProperty, canPerform, maskTenantForRole } from '@/lib/roles';
import { buildTenantPortalView, hashPortalSecret, verifyHashedOtp } from '@/lib/tenant-portal';
import type { Invoice, MaintenanceTicket, MessageLog, Property, Tenant } from '@/lib/types';

const sampleProperties: Property[] = [
  { id: 'p1', name: 'UNZA Lodge', location: 'Lusaka', type: 'Boarding House', units: 4, occupied: 1 },
  { id: 'p2', name: 'Cairo Mall', location: 'Lusaka', type: 'Shopping Complex', units: 6, occupied: 1 },
];

const sampleTenants: Tenant[] = [
  {
    id: 't1',
    name: 'Chanda Student',
    avatarUrl: '',
    property: 'UNZA Lodge',
    propertyId: 'p1',
    unit: '2',
    phone: '+260971111111',
    email: 'chanda@example.com',
    rentStatus: 'Overdue',
    rentAmount: 1800,
    leaseStartDate: '2026-10-01',
    leaseEndDate: '2027-09-30',
    paymentHistorySummary: '',
    paymentHistory: [{ id: 'pay1', date: '2026-10-01', amount: 1800, method: 'Mobile Money' }],
  },
  {
    id: 't2',
    name: 'KabweHardware',
    avatarUrl: '',
    property: 'Cairo Mall',
    propertyId: 'p2',
    unit: 'B4',
    phone: '+260972222222',
    email: 'shop@example.com',
    rentStatus: 'Paid',
    rentAmount: 7500,
    leaseStartDate: '2026-11-01',
    leaseEndDate: '2027-10-31',
    paymentHistorySummary: '',
    paymentHistory: [{ id: 'pay2', date: '2026-11-01', amount: 7500, method: 'Bank Transfer' }],
  },
];

describe('adaptive spreadsheet export', () => {
  test('uses each property vocabulary and filters cleanly by propertyId', () => {
    const today = new Date('2026-11-20T09:00:00Z');
    const all = buildPortfolioSpreadsheetRows({
      properties: sampleProperties,
      tenants: sampleTenants,
      invoices: [] as Invoice[],
      today,
    });
    expect(all.properties).toHaveLength(2);
    expect(all.properties[0]['Space Term']).toBe('Rooms');
    expect(all.properties[1]['Space Term']).toBe('Shops');

    expect(all.tenantsAndArrears[0].Space).toBe('Room 2');
    expect(all.tenantsAndArrears[0]['Charge Type']).toBe('Rent');
    expect(all.tenantsAndArrears[0]['Arrears Owed (ZMW)']).toBe(1800);

    expect(all.tenantsAndArrears[1].Space).toBe('Shop B4');
    expect(all.tenantsAndArrears[1]['Charge Type']).toBe('Lease & service charge');
    expect(all.tenantsAndArrears[1]['Arrears Owed (ZMW)']).toBe(0);

    const onlyMall = buildPortfolioSpreadsheetRows({
      properties: sampleProperties,
      tenants: sampleTenants,
      invoices: [],
      propertyId: 'p2',
      today,
    });
    expect(onlyMall.properties).toHaveLength(1);
    expect(onlyMall.tenantsAndArrears).toHaveLength(1);
    expect(onlyMall.tenantsAndArrears[0].Name).toBe('KabweHardware');
  });
});

describe('custom invoice branding security and contrast', () => {
  test('accepts raster PNG/JPEG data URLs and blocks SVG or external URLs', () => {
    expect(isValidLogoDataUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==')).toBe(true);
    expect(isValidLogoDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe(true);
    expect(isValidLogoDataUrl('data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Pjwvc2NyaXB0Pjwvc3ZnPg==')).toBe(false);
    expect(isValidLogoDataUrl('https://attacker.example/logo.png')).toBe(false);

    const cleaned = sanitizeInvoiceBranding({
      enabled: true,
      logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
      logoPosition: 'right',
      accentColor: '#FFFFAA',
      businessName: '  Kabwe Estates  ',
      businessEmail: 'not-an-email',
    });
    expect(cleaned.logoDataUrl).toBe('');
    expect(cleaned.logoPosition).toBe('right');
    expect(cleaned.businessName).toBe('Kabwe Estates');
    expect(cleaned.businessEmail).toBe('');
    expect(contrastAgainstWhite(cleaned.accentColor)).toBeGreaterThanOrEqual(3.5);
  });

  test('darkens pale colours automatically while keeping dark brand colours intact', () => {
    expect(ensureReadableAccentColor('#00144A')).toBe('#00144A');
    const darkened = ensureReadableAccentColor('#FFF59D');
    expect(contrastAgainstWhite(darkened)).toBeGreaterThanOrEqual(3.5);
  });
});

describe('custom SMS sender ID validation and outage fallback', () => {
  test('enforces 3-11 alphanumeric chars and blocks impersonated names', () => {
    expect(validateSenderIdName('KabweEst')).toEqual({ ok: true, cleaned: 'KabweEst' });
    expect(validateSenderIdName('AB').ok).toBe(false);
    expect(validateSenderIdName('TooLongSenderName').ok).toBe(false);
    expect(validateSenderIdName('Kabwe!').ok).toBe(false);
    expect(validateSenderIdName('12345').ok).toBe(false);

    for (const impersonated of ['MTN MoMo', 'AirtelZM', 'Zanaco', 'ZRA Tax', 'Mwine', 'PropBot']) {
      expect(validateSenderIdName(impersonated).ok).toBe(false);
    }
  });

  test('detects transient provider/network outages for SMS queueing', () => {
    expect(isTransientSmsOutage('connect ETIMEDOUT 52.1.2.3:443')).toBe(true);
    expect(isTransientSmsOutage('503 Service Unavailable')).toBe(true);
    expect(isTransientSmsOutage('InvalidPhoneNumber')).toBe(false);
  });
});

describe('Owner, Manager and Caretaker roles', () => {
  test('enforces permission matrix across all three roles', () => {
    expect(canPerform('owner', 'manage_billing')).toBe(true);
    expect(canPerform('owner', 'delete_property')).toBe(true);
    expect(canPerform('owner', 'manage_team')).toBe(true);

    expect(canPerform('manager', 'record_payments')).toBe(true);
    expect(canPerform('manager', 'send_bulk_messages')).toBe(true);
    expect(canPerform('manager', 'manage_billing')).toBe(false);
    expect(canPerform('manager', 'delete_property')).toBe(false);
    expect(canPerform('manager', 'manage_team')).toBe(false);

    expect(canPerform('caretaker', 'log_maintenance')).toBe(true);
    expect(canPerform('caretaker', 'log_utilities')).toBe(true);
    expect(canPerform('caretaker', 'view_tenants')).toBe(true);
    expect(canPerform('caretaker', 'view_financials')).toBe(false);
    expect(canPerform('caretaker', 'record_payments')).toBe(false);
    expect(canPerform('caretaker', 'send_bulk_messages')).toBe(false);
  });

  test('enforces per-property scoping and masks tenant financials for Caretakers', () => {
    expect(canAccessProperty({ role: 'caretaker', propertyIds: ['p1'] }, 'p1')).toBe(true);
    expect(canAccessProperty({ role: 'caretaker', propertyIds: ['p1'] }, 'p2')).toBe(false);
    expect(canAccessProperty({ role: 'manager', propertyIds: [] }, 'p2')).toBe(true);

    const masked = maskTenantForRole(sampleTenants[0], 'caretaker');
    expect(masked.name).toBe('Chanda Student');
    expect(masked.rentAmount).toBe(0);
    expect(masked.paymentHistory).toEqual([]);
  });
});

describe('tenant portal OTP and roommate privacy isolation', () => {
  test('verifies 6-digit OTP hashes in constant time', () => {
    const phone = '+260971111111';
    const hash = hashPortalSecret('482910', `otp:${phone}`);
    expect(verifyHashedOtp('482910', hash, phone)).toBe(true);
    expect(verifyHashedOtp('482911', hash, phone)).toBe(false);
    expect(verifyHashedOtp('482910', hash, '+260979999999')).toBe(false);
  });

  test('isolates a shared boarding-house tenant from roommates tickets, notices and details', () => {
    const tickets: MaintenanceTicket[] = [
      {
        id: 'tk-own',
        propertyId: 'p1',
        tenantId: 't1',
        category: 'Plumbing',
        description: 'Sink leaking in Room 2',
        photos: [],
        status: 'open',
        cost: 0,
        createdAt: '2026-11-10T10:00:00Z',
      },
      {
        id: 'tk-roommate',
        propertyId: 'p1',
        tenantId: 't-roommate',
        category: 'Electrical',
        description: 'Roommate socket',
        photos: [],
        status: 'open',
        cost: 0,
        createdAt: '2026-11-11T10:00:00Z',
      },
    ];
    const notices: MessageLog[] = [
      {
        id: 'msg-own',
        tenantId: 't1',
        tenantName: 'Chanda Student',
        message: 'Your rent reminder',
        date: '2026-11-05T09:00:00Z',
        method: 'SMS',
        direction: 'outgoing',
      },
      {
        id: 'msg-roommate',
        tenantId: 't-roommate',
        tenantName: 'Other Student',
        message: 'Roommate private balance',
        date: '2026-11-05T09:00:00Z',
        method: 'SMS',
        direction: 'outgoing',
      },
    ];

    const view = buildTenantPortalView({
      tenant: sampleTenants[0],
      property: sampleProperties[0],
      tickets,
      notices,
      landlordName: 'Mutemwa Properties',
      today: new Date('2026-11-20T09:00:00Z'),
    });

    expect(view.tenant.unitSingular).toBe('Room');
    expect(view.tenant.spaceReference).toBe('Room 2');
    expect(view.rentSummary.amountDue).toBe(1800);
    expect(view.tickets.map((t) => t.id)).toEqual(['tk-own']);
    expect(view.notices.map((n) => n.id)).toEqual(['msg-own']);
    expect(view.onlinePayEnabled).toBe(false);
  });
});
