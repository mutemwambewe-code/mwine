import type { CustomPropertyVocabulary, Property, PropertyType, PropertyUnit } from '@/lib/types';

/**
 * Centralized vocabulary registry keyed by property type.
 *
 * Inside a property—and in SMS, emails, invoices, reminders, and QR pages
 * generated for that property—wording adapts to its type. Account-wide screens
 * (dashboard, settings, top navigation) stay neutral.
 *
 * Adding a new property type requires adding one entry here; screens and
 * message generators read from this module rather than hard-coding terms.
 */

export type PropertyTypeDefinition = {
  value: PropertyType;
  label: string;
  shortDescription: string;
  unitSingular: string;
  unitPlural: string;
  occupantSingular: string;
  occupantPlural: string;
  occupantDisplay: string;
  defaultPrefix: string;
  chargeLabel: string;
  depositLabel: string;
  extraTerms: readonly string[];
  supportsBedSpaces: boolean;
  allowsSharedUnits: boolean;
  capacitySingular: string;
  capacityPlural: string;
  isCommercial: boolean;
  /** Relative pricing weight (never shown directly to visitors as a raw multiplier). */
  weight: number;
};

export const PROPERTY_TYPE_OPTIONS: readonly PropertyTypeDefinition[] = [
  {
    value: 'Boarding House',
    label: 'Boarding House',
    shortDescription: 'Rooms with bed spaces for students or shared tenants',
    unitSingular: 'Room',
    unitPlural: 'Rooms',
    occupantSingular: 'Tenant',
    occupantPlural: 'Tenants',
    occupantDisplay: 'Tenant or student',
    defaultPrefix: 'Room',
    chargeLabel: 'Rent',
    depositLabel: 'Deposit',
    extraTerms: ['Bed space', 'Semester or monthly rent'],
    supportsBedSpaces: true,
    allowsSharedUnits: true,
    capacitySingular: 'bed space',
    capacityPlural: 'bed spaces',
    isCommercial: false,
    weight: 1,
  },
  {
    value: 'Apartment Complex',
    label: 'Apartment Complex',
    shortDescription: 'Multi-unit residential apartments or flats',
    unitSingular: 'Apartment',
    unitPlural: 'Apartments',
    occupantSingular: 'Tenant',
    occupantPlural: 'Tenants',
    occupantDisplay: 'Tenant',
    defaultPrefix: 'Apartment',
    chargeLabel: 'Rent',
    depositLabel: 'Deposit',
    extraTerms: ['Block', 'Floor'],
    supportsBedSpaces: false,
    allowsSharedUnits: false,
    capacitySingular: 'occupant',
    capacityPlural: 'occupants',
    isCommercial: false,
    weight: 1.2,
  },
  {
    value: 'House',
    label: 'House',
    shortDescription: 'Standalone houses, cottages or compounds',
    unitSingular: 'House',
    unitPlural: 'Houses',
    occupantSingular: 'Tenant',
    occupantPlural: 'Tenants',
    occupantDisplay: 'Tenant',
    defaultPrefix: 'House',
    chargeLabel: 'Rent',
    depositLabel: 'Deposit',
    extraTerms: ['Rooms', 'Outbuildings'],
    supportsBedSpaces: false,
    allowsSharedUnits: false,
    capacitySingular: 'occupant',
    capacityPlural: 'occupants',
    isCommercial: false,
    weight: 1.2,
  },
  {
    value: 'Office Building',
    label: 'Office Building',
    shortDescription: 'Offices or suites let to companies and professionals',
    unitSingular: 'Office',
    unitPlural: 'Offices',
    occupantSingular: 'Tenant',
    occupantPlural: 'Tenants',
    occupantDisplay: 'Tenant or company',
    defaultPrefix: 'Office',
    chargeLabel: 'Lease & service charge',
    depositLabel: 'Security deposit',
    extraTerms: ['Floor', 'Lease', 'Service charge'],
    supportsBedSpaces: false,
    allowsSharedUnits: false,
    capacitySingular: 'occupant',
    capacityPlural: 'occupants',
    isCommercial: true,
    weight: 1.5,
  },
  {
    value: 'Shopping Complex',
    label: 'Shopping Complex',
    shortDescription: 'Retail shops, stalls or commercial plazas',
    unitSingular: 'Shop',
    unitPlural: 'Shops',
    occupantSingular: 'Tenant',
    occupantPlural: 'Tenants',
    occupantDisplay: 'Tenant or business',
    defaultPrefix: 'Shop',
    chargeLabel: 'Lease & service charge',
    depositLabel: 'Security deposit',
    extraTerms: ['Lease', 'Turnover', 'Service charge'],
    supportsBedSpaces: false,
    allowsSharedUnits: false,
    capacitySingular: 'occupant',
    capacityPlural: 'occupants',
    isCommercial: true,
    weight: 1.5,
  },
  {
    value: 'Warehouse or Industrial',
    label: 'Warehouse or Industrial',
    shortDescription: 'Storage bays, workshops or industrial units',
    unitSingular: 'Bay',
    unitPlural: 'Bays',
    occupantSingular: 'Tenant',
    occupantPlural: 'Tenants',
    occupantDisplay: 'Tenant or company',
    defaultPrefix: 'Bay',
    chargeLabel: 'Lease & service charge',
    depositLabel: 'Security deposit',
    extraTerms: ['Lease', 'Loading area'],
    supportsBedSpaces: false,
    allowsSharedUnits: false,
    capacitySingular: 'occupant',
    capacityPlural: 'occupants',
    isCommercial: true,
    weight: 1.5,
  },
  {
    value: 'Commercial Mixed Use',
    label: 'Commercial Mixed Use',
    shortDescription: 'Residential and commercial units in one property',
    unitSingular: 'Unit',
    unitPlural: 'Units',
    occupantSingular: 'Tenant',
    occupantPlural: 'Tenants',
    occupantDisplay: 'Tenant',
    defaultPrefix: 'Unit',
    chargeLabel: 'Rent & service charge',
    depositLabel: 'Security deposit',
    extraTerms: ['Residential and commercial units'],
    supportsBedSpaces: false,
    allowsSharedUnits: false,
    capacitySingular: 'occupant',
    capacityPlural: 'occupants',
    isCommercial: true,
    weight: 1.4,
  },
  {
    value: 'Other',
    label: 'Other',
    shortDescription: 'Custom property — rename the unit and occupant words',
    unitSingular: 'Unit',
    unitPlural: 'Units',
    occupantSingular: 'Tenant',
    occupantPlural: 'Tenants',
    occupantDisplay: 'Tenant',
    defaultPrefix: 'Unit',
    chargeLabel: 'Rent',
    depositLabel: 'Deposit',
    extraTerms: ['Custom labels'],
    supportsBedSpaces: false,
    allowsSharedUnits: false,
    capacitySingular: 'occupant',
    capacityPlural: 'occupants',
    isCommercial: false,
    weight: 1,
  },
] as const;

export const ALL_PROPERTY_TYPE_VALUES: readonly [PropertyType, ...PropertyType[]] = [
  'Boarding House',
  'Apartment Complex',
  'Residential Apartments',
  'House',
  'Office Building',
  'Shopping Complex',
  'Warehouse or Industrial',
  'Commercial Mixed Use',
  'Other',
];

export type PropertyVocabulary = PropertyTypeDefinition & {
  unitLower: string;
  unitPluralLower: string;
  occupantLower: string;
  occupantPluralLower: string;
};

const MAX_CUSTOM_TERM_LENGTH = 24;

function cleanTerm(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CUSTOM_TERM_LENGTH);
}

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function simplePlural(singular: string): string {
  if (!singular) return '';
  if (/[^aeiou]y$/i.test(singular)) return `${singular.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(singular)) return `${singular}es`;
  return `${singular}s`;
}

export function cleanCustomVocabulary(input: CustomPropertyVocabulary | undefined | null): CustomPropertyVocabulary | undefined {
  if (!input) return undefined;
  const unitSingular = capitalize(cleanTerm(input.unitSingular));
  const unitPlural = capitalize(cleanTerm(input.unitPlural)) || (unitSingular ? simplePlural(unitSingular) : '');
  const occupantSingular = capitalize(cleanTerm(input.occupantSingular));
  const occupantPlural = capitalize(cleanTerm(input.occupantPlural)) || (occupantSingular ? simplePlural(occupantSingular) : '');

  const cleaned: CustomPropertyVocabulary = {};
  if (unitSingular) cleaned.unitSingular = unitSingular;
  if (unitPlural) cleaned.unitPlural = unitPlural;
  if (occupantSingular) cleaned.occupantSingular = occupantSingular;
  if (occupantPlural) cleaned.occupantPlural = occupantPlural;

  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

/** Maps legacy stored values (like "Residential Apartments") to their canonical definition. */
export function canonicalPropertyType(type: string | undefined | null): PropertyType {
  if (type === 'Residential Apartments') return 'Apartment Complex';
  const match = PROPERTY_TYPE_OPTIONS.find((opt) => opt.value === type);
  return match ? match.value : 'Other';
}

export function propertyVocabulary(
  input?: Pick<Property, 'type' | 'customVocabulary'> | PropertyType | string | null
): PropertyVocabulary {
  const rawType = typeof input === 'string' ? input : input?.type;
  const custom = typeof input === 'object' && input !== null ? cleanCustomVocabulary(input.customVocabulary) : undefined;
  const canonical = canonicalPropertyType(rawType);
  const base = PROPERTY_TYPE_OPTIONS.find((opt) => opt.value === canonical) ?? PROPERTY_TYPE_OPTIONS[PROPERTY_TYPE_OPTIONS.length - 1];

  const unitSingular = canonical === 'Other' && custom?.unitSingular ? custom.unitSingular : base.unitSingular;
  const unitPlural = canonical === 'Other' && custom?.unitPlural ? custom.unitPlural : base.unitPlural;
  const occupantSingular = canonical === 'Other' && custom?.occupantSingular ? custom.occupantSingular : base.occupantSingular;
  const occupantPlural = canonical === 'Other' && custom?.occupantPlural ? custom.occupantPlural : base.occupantPlural;
  const defaultPrefix = canonical === 'Other' && custom?.unitSingular ? custom.unitSingular : base.defaultPrefix;

  return {
    ...base,
    unitSingular,
    unitPlural,
    occupantSingular,
    occupantPlural,
    occupantDisplay: canonical === 'Other' && custom?.occupantSingular ? custom.occupantSingular : base.occupantDisplay,
    defaultPrefix,
    unitLower: unitSingular.toLowerCase(),
    unitPluralLower: unitPlural.toLowerCase(),
    occupantLower: occupantSingular.toLowerCase(),
    occupantPluralLower: occupantPlural.toLowerCase(),
  };
}

/** e.g. "1 room", "12 rooms", "1 shop", "4 offices" */
export function unitCountLabel(vocab: PropertyVocabulary, count: number): string {
  return `${count} ${count === 1 ? vocab.unitLower : vocab.unitPluralLower}`;
}

/** e.g. "1 tenant", "5 tenants" */
export function occupantCountLabel(vocab: PropertyVocabulary, count: number): string {
  return `${count} ${count === 1 ? vocab.occupantLower : vocab.occupantPluralLower}`;
}

export const MAX_UNIT_CAPACITY = 50;

export function sanitizeUnitCapacity(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1) return undefined;
  return Math.min(MAX_UNIT_CAPACITY, n);
}

export type UnitCapacityStatus = {
  capacity: number | null;
  occupied: number;
  remaining: number | null;
  isFull: boolean;
  isOverCapacity: boolean;
  wouldExceedOnAdd: boolean;
  summary: string | null;
};

/** Evaluates bed-space / occupant capacity for one unit (without changing billing counts). */
export function unitCapacityStatus(
  unit: Pick<PropertyUnit, 'capacity'> | undefined | null,
  occupantCount: number,
  vocab: PropertyVocabulary
): UnitCapacityStatus {
  const cap = sanitizeUnitCapacity(unit?.capacity) ?? null;
  if (cap === null) {
    return {
      capacity: null,
      occupied: occupantCount,
      remaining: null,
      isFull: false,
      isOverCapacity: false,
      wouldExceedOnAdd: false,
      summary: null,
    };
  }
  const remaining = Math.max(0, cap - occupantCount);
  const isFull = occupantCount >= cap;
  const isOverCapacity = occupantCount > cap;
  const wouldExceedOnAdd = occupantCount + 1 > cap;
  const spaceWord = cap === 1 ? vocab.capacitySingular : vocab.capacityPlural;
  const summary = isOverCapacity
    ? `${occupantCount} of ${cap} ${spaceWord} (over capacity)`
    : `${occupantCount} of ${cap} ${spaceWord}`;

  return {
    capacity: cap,
    occupied: occupantCount,
    remaining,
    isFull,
    isOverCapacity,
    wouldExceedOnAdd,
    summary,
  };
}

/** All known default prefixes so switching property type only replaces auto-filled prefixes. */
export const DEFAULT_UNIT_PREFIXES: readonly string[] = Array.from(
  new Set([...PROPERTY_TYPE_OPTIONS.map((o) => o.defaultPrefix), 'Flat', ''])
);

/**
 * Formats a unit label naturally with the property's unit word without duplicating it.
 * e.g. ("Room 3", Boarding House) -> "Room 3"; ("104", Boarding House) -> "Room 104";
 * ("4B", Apartment Complex) -> "Apartment 4B".
 */
export function formatUnitReference(unitLabel: string, vocab: PropertyVocabulary): string {
  const trimmed = unitLabel.trim();
  if (!trimmed) return vocab.unitSingular;
  const lower = trimmed.toLowerCase();
  const singularLower = vocab.unitLower;
  if (lower === singularLower || lower.startsWith(`${singularLower} `) || lower.startsWith(`${singularLower}-`)) {
    return trimmed;
  }
  return `${vocab.unitSingular} ${trimmed}`;
}
