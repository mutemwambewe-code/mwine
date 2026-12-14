import { describe, expect, test } from 'bun:test';
import {
  PROPERTY_TYPE_OPTIONS,
  canonicalPropertyType,
  cleanCustomVocabulary,
  formatUnitReference,
  propertyVocabulary,
  sanitizeUnitCapacity,
  unitCapacityStatus,
  unitCountLabel,
} from '@/lib/property-vocabulary';
import { makeUnits } from '@/lib/units';
import { countUnits } from '@/lib/unit-allowance';
import { planTenantMessages } from '@/lib/automation/planner';
import { DEFAULT_AUTOMATION_SETTINGS, composeMessage, recommendedSettings } from '@/lib/automation/settings';
import type { Property } from '@/lib/types';

describe('property vocabulary registry', () => {
  test('covers all eight Mwine property types with distinct unit terms', () => {
    expect(PROPERTY_TYPE_OPTIONS.map((o) => o.value)).toEqual([
      'Boarding House',
      'Apartment Complex',
      'House',
      'Office Building',
      'Shopping Complex',
      'Warehouse or Industrial',
      'Commercial Mixed Use',
      'Other',
    ]);
    expect(propertyVocabulary('Boarding House').unitSingular).toBe('Room');
    expect(propertyVocabulary('Apartment Complex').unitSingular).toBe('Apartment');
    expect(propertyVocabulary('House').unitSingular).toBe('House');
    expect(propertyVocabulary('Office Building').unitSingular).toBe('Office');
    expect(propertyVocabulary('Shopping Complex').unitSingular).toBe('Shop');
    expect(propertyVocabulary('Warehouse or Industrial').unitSingular).toBe('Bay');
    expect(propertyVocabulary('Commercial Mixed Use').unitSingular).toBe('Unit');
  });

  test('normalizes legacy Residential Apartments to Apartment Complex', () => {
    expect(canonicalPropertyType('Residential Apartments')).toBe('Apartment Complex');
    const vocab = propertyVocabulary('Residential Apartments');
    expect(vocab.unitSingular).toBe('Apartment');
    expect(vocab.unitPlural).toBe('Apartments');
  });

  test('Other supports custom unit and occupant labels, cleaned and auto-pluralized', () => {
    const cleaned = cleanCustomVocabulary({ unitSingular: '<b>stall</b>', occupantSingular: 'trader' });
    expect(cleaned).toEqual({
      unitSingular: 'B stall /b',
      unitPlural: 'B stall /bs',
      occupantSingular: 'Trader',
      occupantPlural: 'Traders',
    });

    const vocab = propertyVocabulary({
      type: 'Other',
      customVocabulary: { unitSingular: 'Cottage', occupantSingular: 'Guest' },
    });
    expect(vocab.unitSingular).toBe('Cottage');
    expect(vocab.unitPlural).toBe('Cottages');
    expect(vocab.occupantSingular).toBe('Guest');
    expect(vocab.occupantPlural).toBe('Guests');
    expect(unitCountLabel(vocab, 1)).toBe('1 cottage');
    expect(unitCountLabel(vocab, 4)).toBe('4 cottages');
  });

  test('commercial property types use lease and service charge terminology', () => {
    expect(propertyVocabulary('Office Building').chargeLabel).toBe('Lease & service charge');
    expect(propertyVocabulary('Shopping Complex').chargeLabel).toBe('Lease & service charge');
    expect(propertyVocabulary('Boarding House').chargeLabel).toBe('Rent');
  });

  test('formatUnitReference avoids duplicating the unit word', () => {
    const roomVocab = propertyVocabulary('Boarding House');
    expect(formatUnitReference('Room 3', roomVocab)).toBe('Room 3');
    expect(formatUnitReference('104', roomVocab)).toBe('Room 104');

    const shopVocab = propertyVocabulary('Shopping Complex');
    expect(formatUnitReference('Shop 12', shopVocab)).toBe('Shop 12');
    expect(formatUnitReference('B4', shopVocab)).toBe('Shop B4');
  });
});

describe('boarding house bed spaces and billing rule', () => {
  test('sanitizeUnitCapacity accepts 1..50 and rejects invalid values', () => {
    expect(sanitizeUnitCapacity(4)).toBe(4);
    expect(sanitizeUnitCapacity('2')).toBe(2);
    expect(sanitizeUnitCapacity(99)).toBe(50);
    expect(sanitizeUnitCapacity(0)).toBeUndefined();
    expect(sanitizeUnitCapacity('')).toBeUndefined();
    expect(sanitizeUnitCapacity(undefined)).toBeUndefined();
  });

  test('unitCapacityStatus reports remaining spaces, full state, and over-capacity warnings', () => {
    const vocab = propertyVocabulary('Boarding House');
    expect(unitCapacityStatus({ capacity: 4 }, 2, vocab)).toMatchObject({
      capacity: 4,
      occupied: 2,
      remaining: 2,
      isFull: false,
      isOverCapacity: false,
      wouldExceedOnAdd: false,
      summary: '2 of 4 bed spaces',
    });
    expect(unitCapacityStatus({ capacity: 4 }, 4, vocab)).toMatchObject({
      isFull: true,
      isOverCapacity: false,
      wouldExceedOnAdd: true,
    });
    expect(unitCapacityStatus({ capacity: 2 }, 3, vocab)).toMatchObject({
      isFull: true,
      isOverCapacity: true,
      summary: '3 of 2 bed spaces (over capacity)',
    });
  });

  test('billing counts rooms only, never bed spaces', () => {
    const rooms = makeUnits(['Room 1', 'Room 2', 'Room 3'], [], 4);
    expect(rooms.every((r) => r.capacity === 4)).toBe(true);
    const boardingHouse = { id: 'p1', units: rooms.length, unitList: rooms } as Property;
    // 3 rooms x 4 bed spaces = 12 bed spaces, but Mwine bills strictly 3 units.
    expect(countUnits([boardingHouse])).toBe(3);
  });
});

describe('adaptive wording in automated messages', () => {
  test('reminders use each property type vocabulary automatically', () => {
    const settings = recommendedSettings(DEFAULT_AUTOMATION_SETTINGS);
    const today = new Date(2026, 10, 28); // 3 days before 1 Dec 2026
    const tenant = {
      id: 't1',
      name: 'Bwalya',
      property: 'UNZA Student Lodge',
      propertyId: 'p1',
      unit: '12',
      rentAmount: 1800,
      leaseStartDate: '2026-10-01',
      leaseEndDate: '2027-09-30',
      paymentHistory: [
        { id: 'pay1', date: '2026-10-01', amount: 1800, method: 'Mobile Money' as const },
        { id: 'pay2', date: '2026-11-01', amount: 1800, method: 'Mobile Money' as const },
      ],
    };

    const boardingPlan = planTenantMessages(tenant, settings, today, { type: 'Boarding House' });
    expect(boardingPlan).toHaveLength(1);
    const boardingText = composeMessage(settings, boardingPlan[0].kind, boardingPlan[0].values);
    expect(boardingText).toContain('UNZA Student Lodge, Room 12');

    const shopPlan = planTenantMessages({ ...tenant, property: 'Cairo Plaza', unit: 'B2' }, settings, today, {
      type: 'Shopping Complex',
    });
    const shopText = composeMessage(settings, shopPlan[0].kind, shopPlan[0].values);
    expect(shopText).toContain('Cairo Plaza, Shop B2');
  });
});
