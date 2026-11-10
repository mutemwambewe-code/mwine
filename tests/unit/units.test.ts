import { describe, expect, test } from 'bun:test';
import {
  allowsSharedUnits,
  convertUnitScheme,
  generateUnitLabels,
  makeUnits,
  newUnitId,
  occupancyByUnit,
  occupiedUnitCount,
  suggestUnitsFromTenants,
  unitLabelKey,
} from '@/lib/units';
import type { Property, Tenant } from '@/lib/types';

// Tests build only the fields the unit helpers read.
const asProperty = (value: Partial<Property>) => value as Property;
const asTenants = (value: Partial<Tenant>[]) => value as Tenant[];

describe('generateUnitLabels', () => {
  test('numbered', () => {
    expect(generateUnitLabels({ kind: 'numbered', prefix: 'Flat', count: 3, start: 1, pad: false })).toEqual(['Flat 1', 'Flat 2', 'Flat 3']);
  });

  test('numbered with padding', () => {
    expect(generateUnitLabels({ kind: 'numbered', prefix: 'Shop', count: 3, start: 9, pad: true })).toEqual(['Shop 09', 'Shop 10', 'Shop 11']);
  });

  test('numbered without a prefix', () => {
    expect(generateUnitLabels({ kind: 'numbered', prefix: '', count: 2, start: 1, pad: false })).toEqual(['1', '2']);
  });

  test('blocks', () => {
    expect(generateUnitLabels({ kind: 'blocks', blocks: 2, perBlock: 2 })).toEqual(['A1', 'A2', 'B1', 'B2']);
  });

  test('block letters continue past Z', () => {
    expect(generateUnitLabels({ kind: 'blocks', blocks: 28, perBlock: 1 }).slice(-3)).toEqual(['Z1', 'AA1', 'AB1']);
  });

  test('floors with a ground floor', () => {
    expect(generateUnitLabels({ kind: 'floors', floors: 2, perFloor: 2, ground: true })).toEqual(['G01', 'G02', '101', '102', '201', '202']);
  });

  test('floors without a ground floor', () => {
    expect(generateUnitLabels({ kind: 'floors', floors: 1, perFloor: 3, ground: false })).toEqual(['101', '102', '103']);
  });

  test('a custom list is split and de-duplicated', () => {
    expect(generateUnitLabels({ kind: 'custom', text: 'Shop 1\nshop 01, Kiosk A;  Warehouse \n\n' })).toEqual(['Shop 1', 'Kiosk A', 'Warehouse']);
  });

  test('markup is stripped from custom labels', () => {
    expect(generateUnitLabels({ kind: 'custom', text: '<b>Flat</b> 2' })).toEqual(['b Flat /b 2']);
  });

  test('labels are capped at 24 characters', () => {
    expect(generateUnitLabels({ kind: 'custom', text: 'x'.repeat(60) })[0]).toHaveLength(24);
  });

  test('a property has at most 2,000 units', () => {
    expect(generateUnitLabels({ kind: 'numbered', prefix: 'U', count: 999999, start: 1, pad: false })).toHaveLength(2000);
  });

  test('a negative count gives no units', () => {
    expect(generateUnitLabels({ kind: 'numbered', prefix: 'U', count: -5, start: 1, pad: false })).toEqual([]);
  });
});

describe('matching labels', () => {
  test('case, separators and leading zeros are ignored', () => {
    expect([unitLabelKey('Flat 01'), unitLabelKey('flat1'), unitLabelKey('FLAT-1')]).toEqual(['flat1', 'flat1', 'flat1']);
  });

  test('zeros inside a number are kept', () => {
    expect(unitLabelKey('101')).toBe('101');
  });
});

describe('unit IDs', () => {
  test('are unique', () => {
    expect(new Set(Array.from({ length: 5000 }, () => newUnitId())).size).toBe(5000);
  });

  test('makeUnits keeps the ID of a unit whose label is unchanged', () => {
    const before = makeUnits(['A1', 'A2']);
    const after = makeUnits(['A2', 'A3', 'a1'], before);
    expect(after[0].id).toBe(before[1].id);
    expect(after[2].id).toBe(before[0].id);
    expect([before[0].id, before[1].id]).not.toContain(after[1].id);
  });
});

describe('occupancy', () => {
  const unitList = makeUnits(['A1', 'A2']);
  const property = asProperty({ id: 'p1', name: 'Kabulonga', units: 3, type: 'Residential Apartments', unitList });
  const tenants = asTenants([
    { id: 't1', name: 'Mwila', unit: 'A1', unitId: unitList[0].id, propertyId: 'p1', property: 'Kabulonga' },
    { id: 't2', name: 'Chanda', unit: 'a-02', property: 'Kabulonga' },
    { id: 't3', name: 'Other', unit: 'A1', propertyId: 'p2', property: 'Elsewhere' },
  ]);

  test('matches tenants by unit ID, and older tenants by label', () => {
    const occupancy = occupancyByUnit(property, tenants);
    expect(occupancy.get(unitList[0].id)?.map((tenant) => tenant.id)).toEqual(['t1']);
    expect(occupancy.get(unitList[1].id)?.map((tenant) => tenant.id)).toEqual(['t2']);
  });

  test('ignores tenants of other properties', () => {
    const occupancy = occupancyByUnit(property, tenants);
    expect([...occupancy.values()].flat().some((tenant) => tenant.id === 't3')).toBe(false);
  });

  test('counts occupied units', () => {
    expect(occupiedUnitCount(property, tenants)).toBe(2);
  });

  test('an older property counts its tenants, up to its unit count', () => {
    const legacy = asProperty({ id: 'p9', name: 'Old', units: 1 });
    expect(occupiedUnitCount(legacy, asTenants([{ property: 'Old', unit: 'x' }, { property: 'Old', unit: 'y' }]))).toBe(1);
  });
});

describe('setting up units for an older property', () => {
  const legacy = asProperty({ id: 'p3', name: 'Matero', units: 4, type: 'Boarding House' });
  const tenants = asTenants([
    { id: 'a', unit: 'Room 3', property: 'Matero' },
    { id: 'b', unit: 'room 03', property: 'Matero' },
    { id: 'c', unit: 'Annex', property: 'Matero' },
  ]);

  test("keeps the tenants' unit names first, then fills up to the count", () => {
    expect(suggestUnitsFromTenants(legacy, tenants).units.map((unit) => unit.label)).toEqual(['Room 3', 'Annex', 'Room 1', 'Room 2']);
  });

  test('assigns every tenant a unit', () => {
    expect(suggestUnitsFromTenants(legacy, tenants).assignments.map((a) => [a.tenantId, a.label])).toEqual([
      ['a', 'Room 3'],
      ['b', 'Room 3'],
      ['c', 'Annex'],
    ]);
  });

  test('only boarding houses share rooms', () => {
    expect([allowsSharedUnits('Boarding House'), allowsSharedUnits('Residential Apartments')]).toEqual([true, false]);
  });
});

describe('switching naming style', () => {
  const count = (scheme: Parameters<typeof generateUnitLabels>[0]) => generateUnitLabels(scheme).length;

  test.each([1, 2, 3, 4, 5, 6, 7, 9, 12, 13, 20, 37, 120, 1000, 1998])('keeps exactly %i units through every style, in any order', (units) => {
    let scheme: Parameters<typeof generateUnitLabels>[0] = { kind: 'numbered', prefix: 'Flat', count: units, start: 1, pad: false };
    for (const kind of ['floors', 'blocks', 'numbered', 'floors', 'floors', 'blocks', 'blocks', 'numbered'] as const) {
      scheme = convertUnitScheme(scheme, kind, 'Flat');
      expect(scheme.kind).toBe(kind);
      expect(count(scheme)).toBe(units);
    }
  });

  test('a large prime count that no layout fits gains the fewest units, once, and then stays put', () => {
    for (const units of [499, 1999]) {
      let scheme: Parameters<typeof generateUnitLabels>[0] = convertUnitScheme({ kind: 'numbered', prefix: 'Flat', count: units, start: 1, pad: false }, 'floors', 'Flat');
      const settled = count(scheme);
      expect(settled - units).toBeLessThanOrEqual(2);
      for (const kind of ['numbered', 'blocks', 'floors', 'numbered', 'floors'] as const) {
        scheme = convertUnitScheme(scheme, kind, 'Flat');
        expect(count(scheme)).toBe(settled);
      }
    }
  });

  test('"My own names" starts empty instead of copying the previous list', () => {
    const custom = convertUnitScheme({ kind: 'floors', floors: 2, perFloor: 4, ground: true }, 'custom', 'Flat');
    expect(custom).toEqual({ kind: 'custom', text: '' });
  });

  test('a split that reads naturally is chosen', () => {
    expect(convertUnitScheme({ kind: 'numbered', prefix: 'Flat', count: 8, start: 1, pad: false }, 'blocks', 'Flat')).toEqual({ kind: 'blocks', blocks: 2, perBlock: 4 });
    expect(convertUnitScheme({ kind: 'numbered', prefix: 'Flat', count: 12, start: 1, pad: false }, 'floors', 'Flat')).toEqual({ kind: 'floors', floors: 2, perFloor: 4, ground: true });
    expect(convertUnitScheme({ kind: 'numbered', prefix: 'Flat', count: 5, start: 1, pad: false }, 'blocks', 'Flat')).toEqual({ kind: 'blocks', blocks: 1, perBlock: 5 });
  });
});
