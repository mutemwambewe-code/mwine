import { describe, expect, test } from 'bun:test';
import type { Property, Tenant, UtilityBill } from '@/lib/types';
import {
  calculateUtilitySplit,
  detectUtilitySpike,
  effectiveUtilityStatus,
  evaluateMeterReadings,
  suggestPreviousMeterState,
  summarizeUtilities,
} from '@/lib/utilities';

function makeBill(overrides: Partial<UtilityBill> = {}): UtilityBill {
  return {
    id: 'bill-1',
    propertyId: 'prop-1',
    propertyName: 'Kabulonga Boarding House',
    utilityType: 'Electricity',
    amount: 1500,
    billingPeriodStart: '2026-10-01',
    billingPeriodEnd: '2026-10-31',
    dueDate: '2026-11-10',
    status: 'Pending',
    ...overrides,
  };
}

function makeTenant(overrides: Partial<Tenant> = {}): Tenant {
  return {
    id: 'tenant-1',
    name: 'Chanda Mwila',
    avatarUrl: '',
    property: 'Kabulonga Boarding House',
    propertyId: 'prop-1',
    unit: 'Room 1',
    unitId: 'u1',
    phone: '+260971000001',
    email: '',
    rentStatus: 'Paid',
    rentAmount: 1800,
    leaseStartDate: '2026-01-01',
    leaseEndDate: '2026-12-31',
    paymentHistorySummary: '',
    paymentHistory: [],
    ...overrides,
  };
}

const boardingHouse: Property = {
  id: 'prop-1',
  name: 'Kabulonga Boarding House',
  location: 'Kabulonga, Lusaka',
  type: 'Boarding House',
  units: 4,
  unitList: [
    { id: 'u1', label: 'Room 1', capacity: 2 },
    { id: 'u2', label: 'Room 2', capacity: 2 },
    { id: 'u3', label: 'Room 3', capacity: 2 },
    { id: 'u4', label: 'Room 4', capacity: 2 },
  ],
};

describe('effectiveUtilityStatus', () => {
  test('recalculates Pending vs Overdue from dueDate while preserving Paid', () => {
    const today = new Date('2026-11-15T10:00:00Z');
    expect(effectiveUtilityStatus({ status: 'Paid', dueDate: '2026-10-01' }, today)).toBe('Paid');
    expect(effectiveUtilityStatus({ status: 'Pending', dueDate: '2026-11-10' }, today)).toBe('Overdue');
    expect(effectiveUtilityStatus({ status: 'Pending', dueDate: '2026-11-15' }, today)).toBe('Pending');
    expect(effectiveUtilityStatus({ status: 'Overdue', dueDate: '2026-11-20' }, today)).toBe('Pending');
  });
});

describe('evaluateMeterReadings', () => {
  test('computes kWh and m³ consumption delta and effective rate per unit', () => {
    const power = evaluateMeterReadings({
      utilityType: 'Electricity',
      previousReading: 1200,
      currentReading: 1620,
      amountKwacha: 840,
    });
    expect(power).toEqual({
      ok: true,
      consumption: 420,
      unit: 'kWh',
      ratePerUnit: 2,
    });

    const water = evaluateMeterReadings({
      utilityType: 'Water',
      previousReading: '100.5',
      currentReading: '138.5',
      amountKwacha: 570,
    });
    expect(water).toEqual({
      ok: true,
      consumption: 38,
      unit: 'm³',
      ratePerUnit: 15,
    });
  });

  test('allows blank readings and rejects partial, negative, or backwards readings', () => {
    expect(
      evaluateMeterReadings({ utilityType: 'Garbage', previousReading: '', currentReading: '' })
    ).toEqual({ ok: true, consumption: null, unit: null, ratePerUnit: null });

    const oneSide = evaluateMeterReadings({
      utilityType: 'Electricity',
      previousReading: 500,
      currentReading: '',
    });
    expect(oneSide.ok).toBe(false);

    const backwards = evaluateMeterReadings({
      utilityType: 'Electricity',
      previousReading: 500,
      currentReading: 480,
    });
    expect(backwards.ok).toBe(false);

    const negative = evaluateMeterReadings({
      utilityType: 'Water',
      previousReading: -5,
      currentReading: 10,
    });
    expect(negative.ok).toBe(false);
  });
});

describe('suggestPreviousMeterState', () => {
  test('picks latest currentReading and meterNumber for matching property and utility type', () => {
    const bills: UtilityBill[] = [
      makeBill({
        id: 'b-aug',
        billingPeriodEnd: '2026-08-31',
        meterNumber: 'ZESCO-001',
        currentReading: 1100,
      }),
      makeBill({
        id: 'b-sep',
        billingPeriodEnd: '2026-09-30',
        meterNumber: 'ZESCO-001-NEW',
        currentReading: 1450,
      }),
      makeBill({
        id: 'b-water',
        utilityType: 'Water',
        billingPeriodEnd: '2026-10-31',
        meterNumber: 'LWSC-99',
        currentReading: 88,
      }),
    ];

    expect(suggestPreviousMeterState('prop-1', 'Electricity', bills)).toEqual({
      meterNumber: 'ZESCO-001-NEW',
      previousReading: 1450,
    });
    expect(suggestPreviousMeterState('prop-1', 'Garbage', bills)).toEqual({
      meterNumber: '',
      previousReading: undefined,
    });
  });
});

describe('calculateUtilitySplit', () => {
  const tenants: Tenant[] = [
    makeTenant({ id: 't1', unitId: 'u1', unit: 'Room 1' }),
    makeTenant({ id: 't2', unitId: 'u1', unit: 'Room 1' }), // shares Room 1
    makeTenant({ id: 't3', unitId: 'u2', unit: 'Room 2' }), // occupies Room 2 (Rooms 3 & 4 vacant)
  ];

  test('splits in whole ngwee across occupied rooms, all rooms, or individual boarding-house tenants', () => {
    const ownerCovered = calculateUtilitySplit(
      { amount: 1000, splitMethod: 'landlord', propertyId: 'prop-1' },
      boardingHouse,
      tenants
    );
    expect(ownerCovered.label).toBe('Owner covered');
    expect(ownerCovered.shareAmount).toBe(1000);

    // 2 occupied rooms (Room 1 & Room 2) -> K1,000 / 2 = K500 / occupied room (2)
    const occupiedSplit = calculateUtilitySplit(
      { amount: 1000, splitMethod: 'equal_occupied_units', propertyId: 'prop-1' },
      boardingHouse,
      tenants
    );
    expect(occupiedSplit.divisor).toBe(2);
    expect(occupiedSplit.shareAmount).toBe(500);
    expect(occupiedSplit.label).toBe('K500 / occupied room (2)');

    // All 4 rooms -> K1,000 / 4 = K250 / room (4)
    const allUnitsSplit = calculateUtilitySplit(
      { amount: 1000, splitMethod: 'equal_all_units', propertyId: 'prop-1' },
      boardingHouse,
      tenants
    );
    expect(allUnitsSplit.divisor).toBe(4);
    expect(allUnitsSplit.shareAmount).toBe(250);
    expect(allUnitsSplit.label).toBe('K250 / room (4)');

    // 3 tenants across bed spaces -> ceil(100000 ngwee / 3) = 33334 ngwee = K333.34
    const tenantSplit = calculateUtilitySplit(
      { amount: 1000, splitMethod: 'equal_tenants', propertyId: 'prop-1' },
      boardingHouse,
      tenants
    );
    expect(tenantSplit.divisor).toBe(3);
    expect(tenantSplit.shareNgwee).toBe(33334);
    expect(tenantSplit.shareAmount).toBe(333.34);
    expect(tenantSplit.label).toBe('K333.34 / bed space / tenant (3)');
  });

  test('handles zero occupants gracefully without dividing by zero', () => {
    const emptySplit = calculateUtilitySplit(
      { amount: 900, splitMethod: 'equal_occupied_units', propertyId: 'prop-1' },
      boardingHouse,
      []
    );
    expect(emptySplit.divisor).toBe(0);
    expect(emptySplit.shareAmount).toBe(0);
    expect(emptySplit.label).toContain('No occupied rooms');
  });
});

describe('detectUtilitySpike', () => {
  test('flags bills >= 30% above trailing average when at least 2 prior bills exist', () => {
    const aug = makeBill({ id: 'aug', billingPeriodEnd: '2026-08-31', amount: 1000 });
    const sep = makeBill({ id: 'sep', billingPeriodEnd: '2026-09-30', amount: 1000 });
    const octSpike = makeBill({ id: 'oct', billingPeriodEnd: '2026-10-31', amount: 1450 });
    const novFuture = makeBill({ id: 'nov', billingPeriodEnd: '2026-11-30', amount: 3000 });

    const all = [aug, sep, octSpike, novFuture];

    // aug has 0 prior bills, sep has 1 prior bill -> neither spikes even with novFuture in list
    expect(detectUtilitySpike(aug, all).isSpike).toBe(false);
    expect(detectUtilitySpike(sep, all).isSpike).toBe(false);

    // octSpike has 2 prior bills averaging K1,000 -> +45% spike
    const spike = detectUtilitySpike(octSpike, all);
    expect(spike.isSpike).toBe(true);
    expect(spike.percentAbove).toBe(45);
    expect(spike.trailingAverage).toBe(1000);
  });
});

describe('summarizeUtilities', () => {
  test('aggregates paid, pending, overdue, due-soon, and property/type breakdowns in integer ngwee', () => {
    const today = new Date('2026-11-12T08:00:00Z');
    const bills: UtilityBill[] = [
      makeBill({
        id: 'b1',
        propertyId: 'p1',
        propertyName: 'Roma Flats',
        utilityType: 'Electricity',
        amount: 1200.5,
        dueDate: '2026-11-05', // past due -> Overdue
        status: 'Pending',
      }),
      makeBill({
        id: 'b2',
        propertyId: 'p1',
        propertyName: 'Roma Flats',
        utilityType: 'Water',
        amount: 450.25,
        dueDate: '2026-11-16', // 4 days away -> Pending + dueSoon
        status: 'Pending',
      }),
      makeBill({
        id: 'b3',
        propertyId: 'p2',
        propertyName: 'Woodlands Offices',
        utilityType: 'Internet',
        amount: 2000,
        dueDate: '2026-10-25',
        status: 'Paid',
      }),
    ];

    const summary = summarizeUtilities(bills, today);
    expect(summary.overdueCount).toBe(1);
    expect(summary.overdueTotal).toBe(1200.5);
    expect(summary.pendingCount).toBe(1);
    expect(summary.pendingTotal).toBe(450.25);
    expect(summary.dueSoonCount).toBe(1);
    expect(summary.paidCount).toBe(1);
    expect(summary.paidTotal).toBe(2000);

    expect(summary.byProperty[0]).toEqual({
      propertyId: 'p2',
      propertyName: 'Woodlands Offices',
      totalAmount: 2000,
      unpaidAmount: 0,
      count: 1,
    });
    expect(summary.byProperty[1]).toEqual({
      propertyId: 'p1',
      propertyName: 'Roma Flats',
      totalAmount: 1650.75,
      unpaidAmount: 1650.75,
      count: 2,
    });
  });
});
