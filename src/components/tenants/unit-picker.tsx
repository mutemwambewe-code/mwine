'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Property, Tenant } from '@/lib/types';
import { allowsSharedUnits, occupancyByUnit, propertyUnits } from '@/lib/units';
import { propertyVocabulary, unitCapacityStatus } from '@/lib/property-vocabulary';

type Props = {
  property: Property | undefined;
  tenants: Tenant[];
  unitId: string | undefined;
  label: string;
  /** The tenant being edited, whose own unit always stays selectable. */
  currentTenantId?: string;
  onChange: (unitId: string | undefined, label: string) => void;
};

/**
 * Chooses a tenant's unit. On a property with named units it is a list, with
 * vacant units first; on an older property it stays a text box until the
 * landlord names the units. Uses the property's vocabulary and warns when a
 * shared room is at or over its bed-space capacity.
 */
export function UnitPicker({ property, tenants, unitId, label, currentTenantId, onChange }: Props) {
  const units = propertyUnits(property);
  const shared = allowsSharedUnits(property?.type);
  const vocab = useMemo(() => propertyVocabulary(property), [property]);

  const options = useMemo(() => {
    if (!property || !units) return null;
    const occupancy = occupancyByUnit(
      property,
      tenants.filter((tenant) => tenant.id !== currentTenantId)
    );
    const rows = units.map((unit) => {
      const occupants = occupancy.get(unit.id) ?? [];
      return {
        unit,
        occupants,
        capacity: unitCapacityStatus(unit, occupants.length, vocab),
      };
    });
    return {
      rows,
      vacant: rows.filter((row) => row.occupants.length === 0),
      occupied: rows.filter((row) => row.occupants.length > 0),
    };
  }, [property, units, tenants, currentTenantId, vocab]);

  const selectedRow = useMemo(
    () => (unitId && options ? options.rows.find((row) => row.unit.id === unitId) : undefined),
    [unitId, options]
  );

  if (!property) {
    return <Input disabled placeholder="Choose a property first" />;
  }

  if (!options) {
    return (
      <div className="space-y-1.5">
        <Input
          value={label}
          placeholder={`e.g. ${vocab.defaultPrefix} 1`}
          onChange={(event) => onChange(undefined, event.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          <Link href={`/properties/${property.id}`} className="font-medium text-primary hover:underline">
            Name this property&apos;s {vocab.unitPluralLower}
          </Link>{' '}
          to choose from a list.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Select
        value={unitId}
        onValueChange={(id) => {
          const unit = propertyUnits(property)?.find((u) => u.id === id);
          if (unit) onChange(unit.id, unit.label);
        }}
      >
        <SelectTrigger>
          <SelectValue
            placeholder={
              options.vacant.length > 0 || shared
                ? `Choose a ${vocab.unitLower}`
                : `No vacant ${vocab.unitPluralLower}`
            }
          />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {options.vacant.length > 0 && (
            <SelectGroup>
              <SelectLabel>Vacant</SelectLabel>
              {options.vacant.map(({ unit, capacity }) => (
                <SelectItem key={unit.id} value={unit.id}>
                  {unit.label}
                  {capacity.capacity ? ` · ${capacity.capacity} ${capacity.capacity === 1 ? vocab.capacitySingular : vocab.capacityPlural}` : ''}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
          {options.occupied.length > 0 && (
            <SelectGroup>
              <SelectLabel>{shared ? 'Occupied (shared rooms)' : 'Occupied'}</SelectLabel>
              {options.occupied.map(({ unit, occupants, capacity }) => (
                <SelectItem key={unit.id} value={unit.id} disabled={!shared}>
                  {unit.label}
                  {capacity.summary ? ` · ${capacity.summary}` : ''} · {occupants.map((t) => t.name).join(', ')}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
        </SelectContent>
      </Select>

      {selectedRow && selectedRow.capacity.wouldExceedOnAdd && (
        <p className="flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>
            {selectedRow.unit.label} is already full ({selectedRow.capacity.summary}). Adding another{' '}
            {vocab.occupantLower} will go over its {vocab.capacitySingular} capacity.
          </span>
        </p>
      )}
    </div>
  );
}

/** True when a property with named units has no unit left for a new tenant. */
export function hasNoFreeUnit(property: Property | undefined, tenants: Tenant[]): boolean {
  const units = propertyUnits(property);
  if (!property || !units || allowsSharedUnits(property.type)) return false;
  const occupied = occupancyByUnit(property, tenants);
  return units.every((unit) => occupied.has(unit.id));
}
