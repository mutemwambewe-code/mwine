'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { BedDouble, DoorOpen, Loader2, MoreHorizontal, Pencil, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type { Property, Tenant } from '@/lib/types';
import {
  MAX_UNITS_PER_PROPERTY,
  cleanUnitLabel,
  defaultUnitPrefix,
  generateUnitLabels,
  makeUnits,
  occupancyByUnit,
  propertyUnits,
  suggestUnitsFromTenants,
  tenantInProperty,
  unitForTenant,
  unitLabelKey,
  type PropertyUnit,
  type UnitScheme,
} from '@/lib/units';
import {
  propertyVocabulary,
  sanitizeUnitCapacity,
  unitCapacityStatus,
  unitCountLabel,
} from '@/lib/property-vocabulary';
import { formatNumber } from '@/lib/pricing';
import { useProperties } from './property-provider';
import { UnitNamingFields } from './unit-naming';
import { useUnitAllowance } from '@/components/billing/unit-allowance';

type Filter = 'all' | 'vacant' | 'occupied';
const VISIBLE_STEP = 120;

/**
 * Tenants whose unit should be updated after the list changes. Each tenant is
 * matched against the list as it was (older tenants only have a label), then
 * follows that unit's ID into the new list, so a rename carries them along.
 */
function tenantUpdatesFor(before: PropertyUnit[] | null, units: PropertyUnit[], property: Property, tenants: Tenant[]) {
  return tenants
    .filter((tenant) => tenantInProperty(tenant, property))
    .flatMap((tenant) => {
      const previous = before ? unitForTenant(before, tenant) : undefined;
      const unit = previous ? units.find((u) => u.id === previous.id) : unitForTenant(units, tenant);
      if (!unit) return [];
      const unchanged = tenant.unitId === unit.id && tenant.unit === unit.label && tenant.propertyId === property.id;
      return unchanged ? [] : [{ tenantId: tenant.id, unitId: unit.id, label: unit.label }];
    });
}

export function UnitManager({ property, tenants }: { property: Property; tenants: Tenant[] }) {
  const { saveUnits } = useProperties();
  const { toast } = useToast();
  const units = propertyUnits(property);
  const vocab = useMemo(() => propertyVocabulary(property), [property]);

  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [visible, setVisible] = useState(VISIBLE_STEP);
  const [busy, setBusy] = useState(false);

  // Dialogs
  const [setupOpen, setSetupOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addCapacityInput, setAddCapacityInput] = useState('');
  const [renaming, setRenaming] = useState<PropertyUnit | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [editingCapacity, setEditingCapacity] = useState<PropertyUnit | null>(null);
  const [capacityValue, setCapacityValue] = useState('');
  const [removing, setRemoving] = useState<PropertyUnit | null>(null);

  const prefix = defaultUnitPrefix(property.type, property.customVocabulary);
  const suggestion = useMemo(() => suggestUnitsFromTenants(property, tenants), [property, tenants]);
  const [setupScheme, setSetupScheme] = useState<UnitScheme>({ kind: 'custom', text: '' });
  const [addScheme, setAddScheme] = useState<UnitScheme>({ kind: 'numbered', prefix, count: 1, start: 1, pad: false });

  const occupancy = useMemo(() => occupancyByUnit(property, tenants), [property, tenants]);
  const occupiedCount = units ? units.filter((unit) => occupancy.has(unit.id)).length : 0;

  const filtered = useMemo(() => {
    if (!units) return [];
    const term = unitLabelKey(search);
    return units.filter((unit) => {
      const occupied = occupancy.has(unit.id);
      if (filter === 'vacant' && occupied) return false;
      if (filter === 'occupied' && !occupied) return false;
      if (!term) return true;
      const names = (occupancy.get(unit.id) ?? []).map((t) => t.name.toLowerCase()).join(' ');
      return unitLabelKey(unit.label).includes(term) || names.includes(search.trim().toLowerCase());
    });
  }, [units, occupancy, filter, search]);

  const { current: currentAccountUnits, limit: accountUnitLimit, ensureRoomFor } = useUnitAllowance();

  async function persist(next: PropertyUnit[], message: string) {
    setBusy(true);
    try {
      await saveUnits(property.id, next, tenantUpdatesFor(units, next, property, tenants));
      toast({ title: message });
      return true;
    } catch (error: any) {
      toast({ variant: 'destructive', title: `Could not save ${vocab.unitPluralLower}`, description: error?.message || 'Please try again.' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  // ----- First-time setup for properties created before units had names -----
  function openSetup() {
    setSetupScheme({ kind: 'custom', text: suggestion.units.map((unit) => unit.label).join('\n') });
    setSetupOpen(true);
  }

  async function saveSetup() {
    const labels = generateUnitLabels(setupScheme);
    if (labels.length === 0) return;
    // Reuse the suggested IDs so tenants matched in the suggestion keep their unit.
    const next = makeUnits(labels, suggestion.units);
    if (!ensureRoomFor(next.length - (Number(property.units) || 0))) return;
    if (await persist(next, `${property.name} now has ${unitCountLabel(vocab, next.length)}`)) setSetupOpen(false);
  }

  // ----- Adding units -----
  function openAdd() {
    const nextNumber = (units?.length ?? 0) + 1;
    setAddScheme({ kind: 'numbered', prefix, count: 1, start: nextNumber, pad: false });
    setAddCapacityInput('');
    setAddOpen(true);
  }

  const addPreview = useMemo(() => {
    const existing = new Set((units ?? []).map((unit) => unitLabelKey(unit.label)));
    const labels = generateUnitLabels(addScheme);
    const fresh = labels.filter((label) => !existing.has(unitLabelKey(label)));
    return { fresh, skipped: labels.length - fresh.length };
  }, [addScheme, units]);

  async function saveAdd() {
    if (!units || addPreview.fresh.length === 0) return;
    if (!ensureRoomFor(addPreview.fresh.length)) return;
    const defaultCap = sanitizeUnitCapacity(addCapacityInput);
    const next = [...units, ...makeUnits(addPreview.fresh, [], defaultCap)].slice(0, MAX_UNITS_PER_PROPERTY);
    if (await persist(next, `${unitCountLabel(vocab, addPreview.fresh.length)} added`)) setAddOpen(false);
  }

  // ----- Renaming, capacity, and removing -----
  const renameError = useMemo(() => {
    if (!renaming) return '';
    const label = cleanUnitLabel(renameValue);
    if (!label) return 'Enter a name.';
    const clash = (units ?? []).find((unit) => unit.id !== renaming.id && unitLabelKey(unit.label) === unitLabelKey(label));
    return clash ? `${clash.label} already exists in this property.` : '';
  }, [renaming, renameValue, units]);

  async function saveRename() {
    if (!units || !renaming || renameError) return;
    const label = cleanUnitLabel(renameValue);
    const next = units.map((unit) => (unit.id === renaming.id ? { ...unit, label } : unit));
    if (await persist(next, `Renamed to ${label}`)) setRenaming(null);
  }

  async function saveCapacity() {
    if (!units || !editingCapacity) return;
    const cap = sanitizeUnitCapacity(capacityValue);
    const next = units.map((unit) => {
      if (unit.id !== editingCapacity.id) return unit;
      const { capacity: _old, ...rest } = unit;
      return cap !== undefined ? { ...rest, capacity: cap } : rest;
    });
    const label = cap !== undefined
      ? `${editingCapacity.label} capacity set to ${cap} ${cap === 1 ? vocab.capacitySingular : vocab.capacityPlural}`
      : `${editingCapacity.label} capacity cleared`;
    if (await persist(next, label)) setEditingCapacity(null);
  }

  async function confirmRemove() {
    if (!units || !removing) return;
    const next = units.filter((unit) => unit.id !== removing.id);
    if (await persist(next, `${removing.label} removed`)) setRemoving(null);
  }

  // ----- Legacy property: invite the landlord to name the units -----
  if (!units) {
    const matched = suggestion.assignments.length;
    return (
      <Card className="border-primary/20 bg-primary/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" /> Name your {vocab.unitPluralLower}
          </CardTitle>
          <CardDescription>
            Give each of the {unitCountLabel(vocab, property.units)} in {property.name} its own name. {vocab.occupantPlural} are
            then placed in a {vocab.unitLower} from a list, vacancies show at a glance, and maintenance reports and QR codes know
            exactly which {vocab.unitLower} they are for.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            {matched > 0
              ? `We found ${matched} ${matched === 1 ? vocab.occupantLower : vocab.occupantPluralLower} with ${vocab.unitLower} names already. They will be matched automatically.`
              : 'We will suggest names you can change before saving.'}
          </p>
          <Button onClick={openSetup}>Set up {vocab.unitPluralLower}</Button>
        </CardContent>

        <Dialog open={setupOpen} onOpenChange={setSetupOpen}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
            <DialogHeader>
              <DialogTitle>Name the {vocab.unitPluralLower} in {property.name}</DialogTitle>
              <DialogDescription>
                We started with the {vocab.unitLower} names your {vocab.occupantPluralLower} already have, then filled up to{' '}
                {unitCountLabel(vocab, property.units)}. Change anything you like.
              </DialogDescription>
            </DialogHeader>
            <UnitNamingFields scheme={setupScheme} onChange={setSetupScheme} defaultPrefix={prefix} idPrefix="setup-units" />
            <p className="text-xs text-muted-foreground">
              Your plan is priced on your total number of billable units ({vocab.supportsBedSpaces ? 'rooms, never bed spaces' : vocab.unitPluralLower}),
              so changing the count here changes your account total.
            </p>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setSetupOpen(false)}>Cancel</Button>
              <Button onClick={saveSetup} disabled={busy || generateUnitLabels(setupScheme).length === 0}>
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save {vocab.unitPluralLower}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </Card>
    );
  }

  const newTotalAfterAdd = currentAccountUnits + addPreview.fresh.length;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <DoorOpen className="h-5 w-5" /> {vocab.unitPlural}
            </CardTitle>
            <CardDescription>
              {occupiedCount} of {unitCountLabel(vocab, units.length)} occupied · {units.length - occupiedCount} vacant
            </CardDescription>
          </div>
          <Button onClick={openAdd} variant="outline">
            <Plus className="mr-2 h-4 w-4" /> Add {vocab.unitPluralLower}
          </Button>
        </div>
        <div className="flex flex-col gap-2 pt-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Find a ${vocab.unitLower} or ${vocab.occupantLower}`}
              className="pl-9"
            />
          </div>
          <div className="flex rounded-lg border p-0.5">
            {(['all', 'vacant', 'occupied'] as Filter[]).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setFilter(option)}
                className={cn(
                  'flex-1 rounded-md px-3 py-1.5 text-sm capitalize transition-colors',
                  filter === option ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
                )}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {filtered.length === 0 ? (
          <p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
            No {vocab.unitPluralLower} match.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {filtered.slice(0, visible).map((unit) => {
              const occupants = occupancy.get(unit.id) ?? [];
              const capInfo = unitCapacityStatus(unit, occupants.length, vocab);
              return (
                <div
                  key={unit.id}
                  className={cn(
                    'group flex items-start justify-between gap-2 rounded-xl border p-3',
                    occupants.length > 0 ? 'bg-background' : 'border-dashed bg-muted/30'
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <p className="truncate font-semibold">{unit.label}</p>
                    {occupants.length > 0 ? (
                      <div className="truncate text-xs text-muted-foreground">
                        {occupants.map((tenant, index) => (
                          <span key={tenant.id}>
                            {index > 0 && ', '}
                            <Link href={`/tenants/${tenant.id}`} className="hover:text-foreground hover:underline">
                              {tenant.name}
                            </Link>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <Badge variant="outline" className="text-[10px]">Vacant</Badge>
                    )}
                    {capInfo.summary && (
                      <p
                        className={cn(
                          'text-[11px] font-medium',
                          capInfo.isOverCapacity
                            ? 'text-destructive'
                            : capInfo.isFull
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-muted-foreground'
                        )}
                      >
                        {capInfo.summary}
                      </p>
                    )}
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={`Options for ${unit.label}`}>
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => { setRenaming(unit); setRenameValue(unit.label); }}>
                        <Pencil className="mr-2 h-4 w-4" /> Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => {
                          setEditingCapacity(unit);
                          setCapacityValue(unit.capacity ? String(unit.capacity) : '');
                        }}
                      >
                        <BedDouble className="mr-2 h-4 w-4" />
                        {vocab.supportsBedSpaces ? 'Set bed spaces' : 'Set capacity'}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={occupants.length > 0}
                        className="text-destructive"
                        onSelect={() => setRemoving(unit)}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />{' '}
                        {occupants.length > 0 ? `Remove (move ${vocab.occupantPluralLower} first)` : 'Remove'}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              );
            })}
          </div>
        )}
        {filtered.length > visible && (
          <div className="pt-4 text-center">
            <Button variant="ghost" onClick={() => setVisible((v) => v + VISIBLE_STEP)}>
              Show more ({filtered.length - visible} left)
            </Button>
          </div>
        )}
      </CardContent>

      {/* Add units */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Add {vocab.unitPluralLower} to {property.name}</DialogTitle>
            <DialogDescription>Names that already exist in this property are skipped.</DialogDescription>
          </DialogHeader>
          <UnitNamingFields scheme={addScheme} onChange={setAddScheme} defaultPrefix={prefix} idPrefix="more-units" />
          {vocab.supportsBedSpaces && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 p-3">
              <div>
                <label htmlFor="add-unit-bed-spaces" className="text-xs font-semibold">
                  Bed spaces per new room (optional)
                </label>
                <p className="text-[11px] text-muted-foreground">
                  Does not affect Mwine billing — rooms only count as units.
                </p>
              </div>
              <Input
                id="add-unit-bed-spaces"
                type="number"
                inputMode="numeric"
                min={1}
                max={50}
                value={addCapacityInput}
                onChange={(e) => setAddCapacityInput(e.target.value)}
                placeholder="e.g. 2"
                className="h-9 w-24 bg-background text-right font-semibold"
              />
            </div>
          )}
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">
              Adding {unitCountLabel(vocab, addPreview.fresh.length)}
              {addPreview.skipped > 0 ? ` (${addPreview.skipped} already exist)` : ''} · New account total:{' '}
              {formatNumber(newTotalAfterAdd)} {newTotalAfterAdd === 1 ? 'unit' : 'units'}
              {accountUnitLimit !== null ? ` of ${formatNumber(accountUnitLimit)}` : ''}
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button onClick={saveAdd} disabled={busy || addPreview.fresh.length === 0 || units.length + addPreview.fresh.length > MAX_UNITS_PER_PROPERTY}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Add {addPreview.fresh.length ? unitCountLabel(vocab, addPreview.fresh.length) : vocab.unitPluralLower}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename */}
      <Dialog open={renaming !== null} onOpenChange={(open) => !open && setRenaming(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Rename {renaming?.label}</DialogTitle>
            <DialogDescription>
              {vocab.occupantPlural} in this {vocab.unitLower}, and their future invoices, show the new name.
            </DialogDescription>
          </DialogHeader>
          <Input value={renameValue} maxLength={24} onChange={(e) => setRenameValue(e.target.value)} autoFocus />
          {renameError && <p className="text-sm text-destructive">{renameError}</p>}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRenaming(null)}>Cancel</Button>
            <Button onClick={saveRename} disabled={busy || Boolean(renameError)}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit bed spaces / capacity */}
      <Dialog open={editingCapacity !== null} onOpenChange={(open) => !open && setEditingCapacity(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>
              {vocab.supportsBedSpaces ? `Bed spaces for ${editingCapacity?.label}` : `Capacity for ${editingCapacity?.label}`}
            </DialogTitle>
            <DialogDescription>
              {vocab.supportsBedSpaces
                ? 'Set how many students or tenants this room holds. Leave blank to clear. Only rooms count towards your Mwine plan.'
                : `Optional maximum ${vocab.occupantPluralLower} for this ${vocab.unitLower}. Leave blank to clear.`}
            </DialogDescription>
          </DialogHeader>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={50}
            value={capacityValue}
            onChange={(e) => setCapacityValue(e.target.value)}
            placeholder={vocab.supportsBedSpaces ? 'e.g. 2 or 4' : 'Optional'}
            autoFocus
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditingCapacity(null)}>Cancel</Button>
            <Button onClick={saveCapacity} disabled={busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Remove */}
      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Remove {removing?.label}?</DialogTitle>
            <DialogDescription>
              This {vocab.unitLower} is taken out of {property.name}, and your billable unit count drops by one. Past
              invoices and messages are kept.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRemoving(null)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmRemove} disabled={busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Remove {vocab.unitLower}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
