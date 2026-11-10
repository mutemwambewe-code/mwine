import { describe, expect, test } from 'bun:test';
import { checkUnitsFit, countUnits, unitLimitFor } from '@/lib/unit-allowance';

describe('unit allowance', () => {
  test('a paid account is limited to the units it paid for', () => {
    expect(unitLimitFor({ subscription_status: 'ACTIVE', role: 'USER' }, 12)).toBe(12);
  });

  test('trials, owner accounts and accounts without a paid plan on file have no limit', () => {
    expect(unitLimitFor({ subscription_status: 'TRIAL', role: 'USER' }, 12)).toBeNull();
    expect(unitLimitFor({ subscription_status: 'ACTIVE', role: 'ADMIN' }, 12)).toBeNull();
    expect(unitLimitFor({ subscription_status: 'ACTIVE', role: 'USER' }, undefined)).toBeNull();
    expect(unitLimitFor(undefined, 5)).toBeNull();
  });

  test('adding fits up to the limit, and past it asks for the plan size that makes room', () => {
    expect(checkUnitsFit(10, 8, 2)).toEqual({ ok: true });
    expect(checkUnitsFit(10, 8, 3)).toEqual({ ok: false, limit: 10, current: 8, needed: 11 });
    expect(checkUnitsFit(null, 500, 100)).toEqual({ ok: true });
    expect(checkUnitsFit(10, 12, 0)).toEqual({ ok: true });
  });

  test('units are counted the way billing counts them', () => {
    expect(countUnits([{ units: 4 }, { units: '3' }, { units: -1 }, { units: 2.5 }, {}])).toBe(7);
  });
});
