import * as XLSX from 'xlsx';
import { calculateRentDetails } from '@/lib/rent';
import { formatUnitReference, propertyVocabulary } from '@/lib/property-vocabulary';
import { invoiceNumber } from '@/lib/rent-payment-details';
import { occupiedUnitCount, tenantInProperty } from '@/lib/units';
import type { Invoice, Property, Tenant } from '@/lib/types';

/**
 * Builds structured, adaptive spreadsheet rows for a landlord's properties,
 * tenants, payments, and invoices. Available on every plan (including limited
 * view-and-add mode after a trial or lapse) and adapts terminology to each
 * property's type (e.g. Room, Apartment, Shop, Office; Rent vs Lease & service charge).
 */

export type ExportDataset = {
  properties: Record<string, string | number>[];
  tenantsAndArrears: Record<string, string | number>[];
  payments: Record<string, string | number>[];
  invoices: Record<string, string | number>[];
};

export function buildPortfolioSpreadsheetRows(input: {
  properties: Property[];
  tenants: Tenant[];
  invoices: Invoice[];
  propertyId?: string;
  today?: Date;
}): ExportDataset {
  const today = input.today ?? new Date();
  const targetProperties = input.propertyId
    ? input.properties.filter((p) => p.id === input.propertyId)
    : input.properties;

  const targetTenants = input.propertyId
    ? input.tenants.filter((t) => targetProperties.some((p) => tenantInProperty(t, p)))
    : input.tenants;

  const targetInvoices = input.propertyId
    ? input.invoices.filter(
        (inv) =>
          inv.propertyId === input.propertyId ||
          targetTenants.some((t) => t.id === inv.tenantId)
      )
    : input.invoices;

  const propertyRows = targetProperties.map((property) => {
    const vocab = propertyVocabulary(property);
    const occupied = occupiedUnitCount(property, input.tenants);
    return {
      Property: property.name,
      Type: property.type,
      Location: property.location,
      'Space Term': vocab.unitPlural,
      'Total Units': property.units,
      Occupied: occupied,
      Vacant: Math.max(0, property.units - occupied),
    };
  });

  const tenantRows = targetTenants.map((tenant) => {
    const property = input.properties.find((p) => tenantInProperty(tenant, p));
    const vocab = propertyVocabulary(property);
    const rent = calculateRentDetails(tenant, today);
    const arrears = Math.max(0, rent.balance);
    const credit = rent.balance < 0 ? Math.abs(rent.balance) : 0;

    return {
      Name: tenant.name,
      Role: vocab.occupantSingular,
      Property: property?.name ?? tenant.property,
      Space: formatUnitReference(String(tenant.unit ?? ''), vocab),
      Phone: tenant.phone,
      Email: tenant.email || '',
      'Charge Type': vocab.chargeLabel,
      'Monthly Charge (ZMW)': Number(tenant.rentAmount) || 0,
      Status: rent.rentStatus,
      'Arrears Owed (ZMW)': arrears,
      'Credit Carryover (ZMW)': credit,
      'Next Due Date': rent.nextDueDate,
      'Lease Start': tenant.leaseStartDate,
      'Lease End': tenant.leaseEndDate,
    };
  });

  const paymentRows = targetTenants.flatMap((tenant) => {
    const property = input.properties.find((p) => tenantInProperty(tenant, p));
    const vocab = propertyVocabulary(property);
    const space = formatUnitReference(String(tenant.unit ?? ''), vocab);
    return (tenant.paymentHistory ?? []).map((payment) => ({
      Date: payment.date,
      [vocab.occupantSingular]: tenant.name,
      Property: property?.name ?? tenant.property,
      Space: space,
      'Amount (ZMW)': Number(payment.amount) || 0,
      Method: payment.method,
      Reference: payment.reference || '',
    }));
  });
  paymentRows.sort((a, b) => String(b.Date).localeCompare(String(a.Date)));

  const invoiceRows = targetInvoices.map((inv) => ({
    'Invoice Number': invoiceNumber(inv.id),
    'Issue Date': inv.issueDate,
    'Due Date': inv.dueDate,
    Recipient: inv.tenantName,
    Property: inv.propertyName,
    'Total (ZMW)': Number(inv.totalAmount) || 0,
    Status: inv.status,
  }));

  return {
    properties: propertyRows,
    tenantsAndArrears: tenantRows,
    payments: paymentRows,
    invoices: invoiceRows,
  };
}

function sheetFromRows(rows: Record<string, string | number>[], emptyHeaders: string[]): XLSX.WorkSheet {
  if (rows.length === 0) {
    return XLSX.utils.aoa_to_sheet([emptyHeaders]);
  }
  return XLSX.utils.json_to_sheet(rows);
}

export function downloadPortfolioSpreadsheet(input: {
  properties: Property[];
  tenants: Tenant[];
  invoices: Invoice[];
  propertyId?: string;
}): string {
  const dataset = buildPortfolioSpreadsheetRows(input);
  const workbook = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    workbook,
    sheetFromRows(dataset.properties, ['Property', 'Type', 'Location', 'Space Term', 'Total Units', 'Occupied', 'Vacant']),
    'Properties'
  );
  XLSX.utils.book_append_sheet(
    workbook,
    sheetFromRows(dataset.tenantsAndArrears, [
      'Name',
      'Role',
      'Property',
      'Space',
      'Phone',
      'Email',
      'Charge Type',
      'Monthly Charge (ZMW)',
      'Status',
      'Arrears Owed (ZMW)',
      'Credit Carryover (ZMW)',
      'Next Due Date',
      'Lease Start',
      'Lease End',
    ]),
    'Tenants & Arrears'
  );
  XLSX.utils.book_append_sheet(
    workbook,
    sheetFromRows(dataset.payments, ['Date', 'Tenant', 'Property', 'Space', 'Amount (ZMW)', 'Method', 'Reference']),
    'Payments'
  );
  XLSX.utils.book_append_sheet(
    workbook,
    sheetFromRows(dataset.invoices, ['Invoice Number', 'Issue Date', 'Due Date', 'Recipient', 'Property', 'Total (ZMW)', 'Status']),
    'Invoices'
  );

  const selectedProp = input.propertyId
    ? input.properties.find((p) => p.id === input.propertyId)?.name
    : undefined;
  const slug = selectedProp
    ? selectedProp.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32)
    : 'Portfolio';
  const datePart = new Date().toISOString().slice(0, 10);
  const filename = `Mwine_${slug || 'Portfolio'}_Export_${datePart}.xlsx`;

  XLSX.writeFile(workbook, filename);
  return filename;
}
