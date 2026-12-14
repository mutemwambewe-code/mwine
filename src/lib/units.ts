import type { CustomPropertyVocabulary, Property, PropertyUnit, Tenant } from '@/lib/types';
import { propertyVocabulary, sanitizeUnitCapacity } from '@/lib/property-vocabulary';

export type { PropertyUnit };

/**
 * Units are the rentable spaces in a property: a flat, a shop, a room. Each has a
 * stable ID and a label the landlord chooses ("Flat 4", "B12", "203"). The list
 * lives on the property document (`unitList`), so it loads with the property and
 * costs no extra reads, and `units` (the count billing uses) always equals its
 * length. Tenants point at a unit by `unitId` and keep its label in `unit` for
 * display. QR codes and maintenance reports refer to units by the same IDs.
 */

export const MAX_UNITS_PER_PROPERTY = 2000;
export const MAX_UNIT_LABEL_LENGTH = 24;

export type UnitScheme =
  | { kind: 'numbered'; prefix: string; count: number; start: number; pad: boolean }
  | { kind: 'blocks'; blocks: number; perBlock: number }
  | { kind: 'floors'; floors: number; perFloor: number; ground: boolean }
  | { kind: 'custom'; text: string };

/** The word tenants and landlords usually use for a unit in this kind of property. */
export function defaultUnitPrefix(
  type: Property['type'] | undefined,
  customVocabulary?: CustomPropertyVocabulary
): string {
  return propertyVocabulary({ type: type ?? 'Other', customVocabulary }).defaultPrefix;
}

export function defaultScheme(
  type: Property['type'] | undefined,
  count = 1,
  customVocabulary?: CustomPropertyVocabulary
): UnitScheme {
  return { kind: 'numbered', prefix: defaultUnitPrefix(type, customVocabulary), count, start: 1, pad: false };
}

/** Trims, squeezes spaces, drops control and markup characters, and caps length. */
export function cleanUnitLabel(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_UNIT_LABEL_LENGTH);
}

/** Compares labels the way people read them: "Flat 01", "flat 1" and "FLAT1" match. */
export function unitLabelKey(label: string): string {
  return cleanUnitLabel(label)
    .toLowerCase()
    .replace(/[\s\-_./#]/g, '')
    .replace(/(\D|^)0+(\d)/g, '$1$2');
}

function blockLetters(index: number): string {
  // A..Z, then AA, AB... for large estates.
  let n = index;
  let letters = '';
  do {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return letters;
}

const clampInt = (value: unknown, min: number, max: number) => {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};

/** Every label a naming scheme produces, cleaned and without repeats. */
export function generateUnitLabels(scheme: UnitScheme): string[] {
  const labels: string[] = [];

  if (scheme.kind === 'numbered') {
    const count = clampInt(scheme.count, 0, MAX_UNITS_PER_PROPERTY);
    const start = clampInt(scheme.start, 0, 100000);
    const width = scheme.pad ? String(start + count - 1).length : 0;
    const prefix = cleanUnitLabel(scheme.prefix);
    for (let i = 0; i < count; i++) {
      const number = String(start + i).padStart(width, '0');
      labels.push(prefix ? `${prefix} ${number}` : number);
    }
  } else if (scheme.kind === 'blocks') {
    const blocks = clampInt(scheme.blocks, 0, 52);
    const perBlock = clampInt(scheme.perBlock, 0, 500);
    for (let b = 0; b < blocks; b++) {
      for (let u = 1; u <= perBlock; u++) labels.push(`${blockLetters(b)}${u}`);
    }
  } else if (scheme.kind === 'floors') {
    const floors = clampInt(scheme.floors, 0, 200);
    const perFloor = clampInt(scheme.perFloor, 0, 200);
    const width = perFloor > 99 ? 3 : 2;
    if (scheme.ground) {
      for (let u = 1; u <= perFloor; u++) labels.push(`G${String(u).padStart(width, '0')}`);
    }
    for (let f = 1; f <= floors; f++) {
      for (let u = 1; u <= perFloor; u++) labels.push(`${f}${String(u).padStart(width, '0')}`);
    }
  } else {
    labels.push(...scheme.text.split(/[\n,;]+/));
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of labels) {
    const label = cleanUnitLabel(raw);
    const key = unitLabelKey(label);
    if (!label || seen.has(key)) continue;
    seen.add(key);
    result.push(label);
    if (result.length >= MAX_UNITS_PER_PROPERTY) break;
  }
  return result;
}

/** The first of `candidates` that splits `count` into whole groups no bigger than `maxGroup`, with at most `maxGroups` groups. */
function evenSplit(count: number, candidates: number[], maxGroup: number, maxGroups: number): { groups: number; size: number } | null {
  for (const size of candidates) {
    if (Number.isInteger(size) && size >= 1 && size <= maxGroup && count % size === 0 && count / size <= maxGroups) return { groups: count / size, size };
  }
  for (let size = Math.min(count, maxGroup); size >= 1; size--) {
    if (count % size === 0 && count / size <= maxGroups) return { groups: count / size, size };
  }
  return null;
}

/** When no even split exists (a large prime), the layout with the fewest extra units. */
function nearestSplit(count: number, maxGroup: number, maxGroups: number): { groups: number; size: number } {
  let best = { groups: Math.ceil(count / maxGroup), size: maxGroup };
  for (let size = 1; size <= maxGroup; size++) {
    const groups = Math.ceil(count / size);
    if (groups <= maxGroups && groups * size < best.groups * best.size) best = { groups, size };
  }
  return best;
}

/**
 * Switches naming style while keeping exactly the same number of units, so
 * trying the styles one after another never adds or drops any. "My own names"
 * starts empty, ready for the landlord's own list.
 */
export function convertUnitScheme(scheme: UnitScheme, kind: UnitScheme['kind'], prefix: string): UnitScheme {
  const count = Math.min(MAX_UNITS_PER_PROPERTY, Math.max(1, generateUnitLabels(scheme).length));
  switch (kind) {
    case 'numbered':
      return { kind, prefix, count, start: 1, pad: false };
    case 'blocks': {
      // Two blocks when the units split evenly, otherwise one block (A1, A2…).
      const split = evenSplit(count, count >= 4 ? [count / 2, count] : [count], 500, 52) ?? nearestSplit(count, 500, 52);
      return { kind, blocks: split.groups, perBlock: split.size };
    }
    case 'floors': {
      // The ground floor counts as one of the levels, so levels × units per floor = count.
      const split = evenSplit(count, [4, 6, 5, 8, 3, 10, 2], 200, 201) ?? nearestSplit(count, 200, 201);
      return { kind, floors: split.groups - 1, perFloor: split.size, ground: true };
    }
    default:
      return { kind: 'custom', text: '' };
  }
}

export function newUnitId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `u${Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 10)}`;
}

/** Turns labels into units, keeping the ID (and capacity) of any existing unit with the same label. */
export function makeUnits(labels: string[], existing: PropertyUnit[] = [], defaultCapacity?: number): PropertyUnit[] {
  const byKey = new Map(existing.map((unit) => [unitLabelKey(unit.label), unit]));
  const usedIds = new Set<string>();
  const cleanDefaultCap = sanitizeUnitCapacity(defaultCapacity);
  return labels.map((label) => {
    const match = byKey.get(unitLabelKey(label));
    if (match && !usedIds.has(match.id)) {
      usedIds.add(match.id);
      const cap = sanitizeUnitCapacity(match.capacity) ?? cleanDefaultCap;
      return cap !== undefined ? { id: match.id, label, capacity: cap } : { id: match.id, label };
    }
    let id = newUnitId();
    while (usedIds.has(id)) id = newUnitId();
    usedIds.add(id);
    return cleanDefaultCap !== undefined ? { id, label, capacity: cleanDefaultCap } : { id, label };
  });
}

/** The property's named units, or null for a property set up before units had names. */
export function propertyUnits(property: Pick<Property, 'unitList'> | undefined | null): PropertyUnit[] | null {
  const list = property?.unitList;
  if (!Array.isArray(list)) return null;
  return list
    .filter((unit): unit is PropertyUnit => typeof unit?.id === 'string' && typeof unit?.label === 'string')
    .map((unit) => {
      const cap = sanitizeUnitCapacity(unit.capacity);
      return cap !== undefined ? { id: unit.id, label: unit.label, capacity: cap } : { id: unit.id, label: unit.label };
    });
}

/** Whether `tenant` belongs to `property`, by ID or, for older tenants, by name. */
export function tenantInProperty(tenant: Pick<Tenant, 'propertyId' | 'property'>, property: Pick<Property, 'id' | 'name'>): boolean {
  return tenant.propertyId ? tenant.propertyId === property.id : tenant.property === property.name;
}

/** The unit a tenant occupies: by unitId, or by label for tenants added before units had IDs. */
export function unitForTenant(units: PropertyUnit[], tenant: Pick<Tenant, 'unitId' | 'unit'>): PropertyUnit | undefined {
  if (tenant.unitId) {
    const byId = units.find((unit) => unit.id === tenant.unitId);
    if (byId) return byId;
  }
  const key = unitLabelKey(tenant.unit ?? '');
  return key ? units.find((unit) => unitLabelKey(unit.label) === key) : undefined;
}

/** Tenants in each unit of a property, keyed by unit ID. */
export function occupancyByUnit<T extends Pick<Tenant, 'unitId' | 'unit' | 'propertyId' | 'property'>>(
  property: Pick<Property, 'id' | 'name' | 'unitList'>,
  tenants: T[]
): Map<string, T[]> {
  const units = propertyUnits(property) ?? [];
  const occupancy = new Map<string, T[]>();
  for (const tenant of tenants) {
    if (!tenantInProperty(tenant, property)) continue;
    const unit = unitForTenant(units, tenant);
    if (!unit) continue;
    occupancy.set(unit.id, [...(occupancy.get(unit.id) ?? []), tenant]);
  }
  return occupancy;
}

/**
 * How many of a property's units are occupied. With named units, a unit shared
 * by two tenants counts once; older properties count their tenants.
 */
export function occupiedUnitCount(
  property: Pick<Property, 'id' | 'name' | 'units' | 'unitList'>,
  tenants: Pick<Tenant, 'unitId' | 'unit' | 'propertyId' | 'property'>[]
): number {
  if (propertyUnits(property)) return occupancyByUnit(property, tenants).size;
  return Math.min(property.units, tenants.filter((tenant) => tenantInProperty(tenant, property)).length);
}

/** Boarding houses commonly let one room to more than one tenant. */
export function allowsSharedUnits(type: Property['type'] | undefined): boolean {
  return propertyVocabulary(type).allowsSharedUnits;
}

/**
 * For a property created before units had names: the units its tenants already
 * name, then generated labels up to the property's unit count. Also says which
 * unit each existing tenant should point at.
 */
export function suggestUnitsFromTenants(
  property: Pick<Property, 'id' | 'name' | 'units' | 'type' | 'customVocabulary'>,
  tenants: Pick<Tenant, 'id' | 'unit' | 'propertyId' | 'property'>[]
): { units: PropertyUnit[]; assignments: { tenantId: string; unitId: string; label: string }[] } {
  const own = tenants.filter((tenant) => tenantInProperty(tenant, property));
  const fromTenants = generateUnitLabels({ kind: 'custom', text: own.map((tenant) => cleanUnitLabel(tenant.unit)).join('\n') });

  const target = Math.max(fromTenants.length, clampInt(property.units, 0, MAX_UNITS_PER_PROPERTY));
  const labels = [...fromTenants];
  const taken = new Set(labels.map(unitLabelKey));
  const prefix = defaultUnitPrefix(property.type, property.customVocabulary);
  for (let n = 1; labels.length < target && n <= MAX_UNITS_PER_PROPERTY * 2; n++) {
    const label = `${prefix} ${n}`;
    if (!taken.has(unitLabelKey(label))) {
      taken.add(unitLabelKey(label));
      labels.push(label);
    }
  }

  const units = makeUnits(labels);
  const assignments = own.flatMap((tenant) => {
    const unit = unitForTenant(units, { unit: tenant.unit });
    return unit ? [{ tenantId: tenant.id, unitId: unit.id, label: unit.label }] : [];
  });
  return { units, assignments };
}
