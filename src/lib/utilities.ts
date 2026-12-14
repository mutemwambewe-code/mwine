import { differenceInCalendarDays, isAfter, parseISO, startOfDay } from 'date-fns';
import { fromNgwee, toNgwee } from '@/lib/pricing';
import { propertyVocabulary } from '@/lib/property-vocabulary';
import { occupiedUnitCount, tenantInProperty } from '@/lib/units';
import type { Property, Tenant, UtilityBill, UtilitySplitMethod, UtilityType } from '@/lib/types';

/**
 * Pure utility tracking logic:
 * - Live overdue/pending status from due dates
 * - Meter reading validation, consumption delta (kWh / m³), and effective unit rate
 * - Auto-suggestion of previous meter reading & meter number from prior bills
 * - Per-unit / per-tenant shared cost splitting in whole ngwee using property vocabulary
 * - Abnormal usage / bill spike detection (>= 30% above trailing average)
 * - Portfolio and per-property utility financial summaries in integer ngwee
 */

export const UTILITY_TYPES: readonly UtilityType[] = [
  'Electricity',
  'Water',
  'Garbage',
  'Security',
  'Internet',
  'Other',
] as const;

export const SPIKE_THRESHOLD_RATIO = 0.3; // 30% above trailing average

export function defaultReadingUnit(type: UtilityType): 'kWh' | 'm³' | null {
  if (type === 'Electricity') return 'kWh';
  if (type === 'Water') return 'm³';
  return null;
}

export type MeterReadingResult =
  | { ok: true; consumption: number | null; unit: 'kWh' | 'm³' | null; ratePerUnit: number | null }
  | { ok: false; error: string };

export function evaluateMeterReadings(input: {
  utilityType: UtilityType;
  previousReading?: number | string | null;
  currentReading?: number | string | null;
  amountKwacha?: number;
}): MeterReadingResult {
  const unit = defaultReadingUnit(input.utilityType);
  const hasPrev = input.previousReading !== undefined && input.previousReading !== null && input.previousReading !== '';
  const hasCurr = input.currentReading !== undefined && input.currentReading !== null && input.currentReading !== '';

  if (!hasPrev && !hasCurr) {
    return { ok: true, consumption: null, unit, ratePerUnit: null };
  }
  if (!hasPrev || !hasCurr) {
    return { ok: false, error: 'Enter both previous and current meter readings, or leave both blank.' };
  }

  const prev = Number(input.previousReading);
  const curr = Number(input.currentReading);
  if (!Number.isFinite(prev) || !Number.isFinite(curr) || prev < 0 || curr < 0) {
    return { ok: false, error: 'Meter readings must be zero or positive numbers.' };
  }
  if (curr < prev) {
    return { ok: false, error: 'Current meter reading cannot be lower than the previous reading.' };
  }

  const consumption = Math.round((curr - prev) * 100) / 100;
  const amount = Number(input.amountKwacha) || 0;
  const ratePerUnit = consumption > 0 && amount > 0 ? Math.round((amount / consumption) * 100) / 100 : null;

  return { ok: true, consumption, unit, ratePerUnit };
}

/** Pre-fills meter number and previous reading from the latest bill for the same property and utility type. */
export function suggestPreviousMeterState(
  propertyId: string,
  utilityType: UtilityType,
  existingBills: UtilityBill[]
): { meterNumber: string; previousReading: number | undefined } {
  const matches = existingBills
    .filter((b) => b.propertyId === propertyId && b.utilityType === utilityType)
    .sort((a, b) => String(b.billingPeriodEnd).localeCompare(String(a.billingPeriodEnd)));

  const withReading = matches.find((b) => typeof b.currentReading === 'number' && Number.isFinite(b.currentReading));
  const withMeter = matches.find((b) => typeof b.meterNumber === 'string' && b.meterNumber.trim().length > 0);

  return {
    meterNumber: withMeter?.meterNumber?.trim() ?? '',
    previousReading: withReading?.currentReading,
  };
}

/** Recalculates live status from `dueDate` whenever a bill is not yet marked `Paid`. */
export function effectiveUtilityStatus(
  bill: Pick<UtilityBill, 'status' | 'dueDate'>,
  today = new Date()
): UtilityBill['status'] {
  if (bill.status === 'Paid') return 'Paid';
  const due = startOfDay(parseISO(bill.dueDate));
  if (Number.isNaN(due.getTime())) return 'Pending';
  return isAfter(startOfDay(today), due) ? 'Overdue' : 'Pending';
}

export type UtilitySplitSummary = {
  method: UtilitySplitMethod;
  divisor: number;
  shareNgwee: number;
  shareAmount: number;
  label: string;
};

/**
 * Splits a utility bill across occupied units, all units, or individual tenants/bed spaces
 * in whole ngwee, adapting the label to the property's vocabulary.
 */
export function calculateUtilitySplit(
  bill: Pick<UtilityBill, 'amount' | 'splitMethod' | 'propertyId'>,
  property: Property | undefined,
  tenants: Tenant[]
): UtilitySplitSummary {
  const method: UtilitySplitMethod = bill.splitMethod ?? 'landlord';
  const totalNgwee = Math.max(0, toNgwee(Number(bill.amount) || 0));
  const vocab = propertyVocabulary(property);

  if (method === 'landlord' || !property) {
    return {
      method: 'landlord',
      divisor: 1,
      shareNgwee: totalNgwee,
      shareAmount: fromNgwee(totalNgwee),
      label: 'Owner covered',
    };
  }

  let divisor = 0;
  let targetNoun = vocab.unitLower;

  if (method === 'equal_occupied_units') {
    divisor = occupiedUnitCount(property, tenants);
    targetNoun = `occupied ${vocab.unitLower}`;
  } else if (method === 'equal_all_units') {
    divisor = Math.max(0, Number(property.units) || 0);
    targetNoun = vocab.unitLower;
  } else if (method === 'equal_tenants') {
    divisor = tenants.filter((t) => tenantInProperty(t, property)).length;
    targetNoun = vocab.supportsBedSpaces ? 'bed space / tenant' : vocab.occupantLower;
  }

  if (divisor <= 0) {
    return {
      method,
      divisor: 0,
      shareNgwee: 0,
      shareAmount: 0,
      label: `No ${targetNoun}s to split across`,
    };
  }

  // Round up to nearest ngwee so collected shares never fall short of the utility bill.
  const shareNgwee = Math.ceil(totalNgwee / divisor);
  const shareAmount = fromNgwee(shareNgwee);

  return {
    method,
    divisor,
    shareNgwee,
    shareAmount,
    label: `K${shareAmount.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(shareAmount) ? 0 : 2, maximumFractionDigits: 2 })} / ${targetNoun} (${divisor})`,
  };
}

export type UtilitySpikeInfo = {
  isSpike: boolean;
  percentAbove: number;
  trailingAverage: number;
};

/**
 * Flags abnormal utility bills (>= 30% higher than the trailing average of prior
 * bills for the same property and utility type, when at least 2 prior bills exist).
 */
export function detectUtilitySpike(bill: UtilityBill, allBills: UtilityBill[]): UtilitySpikeInfo {
  const prior = allBills.filter(
    (candidate) =>
      candidate.id !== bill.id &&
      candidate.propertyId === bill.propertyId &&
      candidate.utilityType === bill.utilityType &&
      Number(candidate.amount) > 0 &&
      String(candidate.billingPeriodEnd) < String(bill.billingPeriodEnd)
  );

  if (prior.length < 2) {
    return { isSpike: false, percentAbove: 0, trailingAverage: 0 };
  }

  const recentPrior = prior
    .sort((a, b) => String(b.billingPeriodEnd).localeCompare(String(a.billingPeriodEnd)))
    .slice(0, 6);

  const avgNgwee =
    recentPrior.reduce((sum, item) => sum + toNgwee(Number(item.amount) || 0), 0) / recentPrior.length;

  if (avgNgwee <= 0) {
    return { isSpike: false, percentAbove: 0, trailingAverage: 0 };
  }

  const currentNgwee = toNgwee(Number(bill.amount) || 0);
  const ratio = (currentNgwee - avgNgwee) / avgNgwee;
  const percentAbove = Math.round(ratio * 100);

  return {
    isSpike: ratio >= SPIKE_THRESHOLD_RATIO,
    percentAbove: Math.max(0, percentAbove),
    trailingAverage: fromNgwee(Math.round(avgNgwee)),
  };
}

export type UtilityPortfolioSummary = {
  paidTotal: number;
  paidCount: number;
  pendingTotal: number;
  pendingCount: number;
  overdueTotal: number;
  overdueCount: number;
  dueSoonCount: number;
  byProperty: { propertyId: string; propertyName: string; totalAmount: number; unpaidAmount: number; count: number }[];
  byType: { utilityType: UtilityType; totalAmount: number; count: number }[];
};

export function summarizeUtilities(bills: UtilityBill[], today = new Date()): UtilityPortfolioSummary {
  let paidNgwee = 0;
  let paidCount = 0;
  let pendingNgwee = 0;
  let pendingCount = 0;
  let overdueNgwee = 0;
  let overdueCount = 0;
  let dueSoonCount = 0;

  const propMap = new Map<string, { propertyName: string; totalNgwee: number; unpaidNgwee: number; count: number }>();
  const typeMap = new Map<UtilityType, { totalNgwee: number; count: number }>();
  const todayStart = startOfDay(today);

  for (const bill of bills) {
    const status = effectiveUtilityStatus(bill, todayStart);
    const ngwee = Math.max(0, toNgwee(Number(bill.amount) || 0));

    if (status === 'Paid') {
      paidNgwee += ngwee;
      paidCount++;
    } else if (status === 'Overdue') {
      overdueNgwee += ngwee;
      overdueCount++;
    } else {
      pendingNgwee += ngwee;
      pendingCount++;
      const due = startOfDay(parseISO(bill.dueDate));
      if (!Number.isNaN(due.getTime())) {
        const days = differenceInCalendarDays(due, todayStart);
        if (days >= 0 && days <= 7) dueSoonCount++;
      }
    }

    const propEntry = propMap.get(bill.propertyId) ?? {
      propertyName: bill.propertyName,
      totalNgwee: 0,
      unpaidNgwee: 0,
      count: 0,
    };
    propEntry.totalNgwee += ngwee;
    if (status !== 'Paid') propEntry.unpaidNgwee += ngwee;
    propEntry.count++;
    propMap.set(bill.propertyId, propEntry);

    const typeEntry = typeMap.get(bill.utilityType) ?? { totalNgwee: 0, count: 0 };
    typeEntry.totalNgwee += ngwee;
    typeEntry.count++;
    typeMap.set(bill.utilityType, typeEntry);
  }

  const byProperty = Array.from(propMap.entries())
    .map(([propertyId, v]) => ({
      propertyId,
      propertyName: v.propertyName,
      totalAmount: fromNgwee(v.totalNgwee),
      unpaidAmount: fromNgwee(v.unpaidNgwee),
      count: v.count,
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount);

  const byType = Array.from(typeMap.entries())
    .map(([utilityType, v]) => ({
      utilityType,
      totalAmount: fromNgwee(v.totalNgwee),
      count: v.count,
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount);

  return {
    paidTotal: fromNgwee(paidNgwee),
    paidCount,
    pendingTotal: fromNgwee(pendingNgwee),
    pendingCount,
    overdueTotal: fromNgwee(overdueNgwee),
    overdueCount,
    dueSoonCount,
    byProperty,
    byType,
  };
}
