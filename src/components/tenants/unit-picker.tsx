'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Property, Tenant } from '@/lib/types';
import { allowsSharedUnits, occupancyByUnit, propertyUnits } from '@/lib/units';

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
 * landlord names the units.
 */
export function UnitPicker({ property, tenants, unitId, label, currentTenantId, onChange }: Props) {
  const units = propertyUnits(property);
  const shared = allowsSharedUnits(property?.type);

  const options = useMemo(() => {
    if (!property || !units) return null;
    const occupancy = occupancyByUnit(
      property,
      tenants.filter((tenant) => tenant.id !== currentTenantId)
    );
    const rows = units.map((unit) => ({ unit, occupants: occupancy.get(unit.id) ?? [] }));
    return {
      vacant: rows.filter((row) => row.occupants.length === 0),
      occupied: rows.filter((row) => row.occupants.length > 0),
    };
  }, [property, units, tenants, currentTenantId]);

  if (!property) {
    return <Input disabled placeholder="Choose a property first" />;
  }

  if (!options) {
    return (
      <div className="space-y-1.5">
        <Input value={label} placeholder="e.g. A01" onChange={(event) => onChange(undefined, event.target.value)} />
        <p className="text-xs text-muted-foreground">
          <Link href={`/properties/${property.id}`} className="font-medium text-primary hover:underline">Name this property&apos;s units</Link>{' '}
          to choose from a list.
        </p>
      </div>
    );
  }

  return (
    <Select
      value={unitId}
      onValueChange={(id) => {
        const unit = propertyUnits(property)?.find((u) => u.id === id);
        if (unit) onChange(unit.id, unit.label);
      }}
    >
      <SelectTrigger>
        <SelectValue placeholder={options.vacant.length > 0 ? 'Choose a unit' : 'No vacant units'} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {options.vacant.length > 0 && (
          <SelectGroup>
            <SelectLabel>Vacant</SelectLabel>
            {options.vacant.map(({ unit }) => (
              <SelectItem key={unit.id} value={unit.id}>{unit.label}</SelectItem>
            ))}
          </SelectGroup>
        )}
        {options.occupied.length > 0 && (
          <SelectGroup>
            <SelectLabel>{shared ? 'Occupied (can be shared)' : 'Occupied'}</SelectLabel>
            {options.occupied.map(({ unit, occupants }) => (
              <SelectItem key={unit.id} value={unit.id} disabled={!shared}>
                {unit.label} · {occupants.map((t) => t.name).join(', ')}
              </SelectItem>
            ))}
          </SelectGroup>
        )}
      </SelectContent>
    </Select>
  );
}

/** True when a property with named units has no unit left for a new tenant. */
export function hasNoFreeUnit(property: Property | undefined, tenants: Tenant[]): boolean {
  const units = propertyUnits(property);
  if (!property || !units || allowsSharedUnits(property.type)) return false;
  const occupied = occupancyByUnit(property, tenants);
  return units.every((unit) => occupied.has(unit.id));
}
