'use client';

import { useEffect, useMemo, useState } from 'react';
import { Building2, Hash, Layers, PenLine } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { MAX_UNITS_PER_PROPERTY, convertUnitScheme, generateUnitLabels, type UnitScheme } from '@/lib/units';

const STYLES = [
  { kind: 'numbered', label: 'Numbered', example: 'Flat 1, Flat 2', icon: Hash },
  { kind: 'blocks', label: 'Blocks', example: 'A1, A2, B1', icon: Building2 },
  { kind: 'floors', label: 'Floors', example: 'G01, 101, 201', icon: Layers },
  { kind: 'custom', label: 'My own names', example: 'Any names', icon: PenLine },
] as const;

/**
 * A count box that can be emptied while typing: tapping it selects the number so
 * a new one replaces it, and it settles on the nearest allowed value when left.
 */
function NumberField({ id, label, value, onChange, min = 0, max }: { id: string; label: string; value: number; onChange: (n: number) => void; min?: number; max: number }) {
  const [text, setText] = useState(Number.isFinite(value) ? String(value) : '');
  const [editing, setEditing] = useState(false);

  // Follow changes made elsewhere, such as switching naming style, but never mid-typing.
  useEffect(() => {
    if (!editing) setText(Number.isFinite(value) ? String(value) : '');
  }, [value, editing]);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={text}
        onFocus={(event) => {
          setEditing(true);
          event.currentTarget.select();
        }}
        onChange={(event) => {
          setText(event.target.value);
          const typed = Math.floor(Number(event.target.value));
          if (event.target.value.trim() !== '' && Number.isFinite(typed)) onChange(Math.min(max, Math.max(min, typed)));
        }}
        onBlur={() => setEditing(false)}
        className="h-10"
      />
    </div>
  );
}

/**
 * Picks how a property's units are named and shows the result. Every unit gets a
 * stable ID when saved, which tenants, maintenance reports and QR codes use.
 */
export function UnitNamingFields({
  scheme,
  onChange,
  defaultPrefix,
  idPrefix = 'units',
}: {
  scheme: UnitScheme;
  onChange: (scheme: UnitScheme) => void;
  defaultPrefix: string;
  idPrefix?: string;
}) {
  const labels = useMemo(() => generateUnitLabels(scheme), [scheme]);
  const preview = labels.slice(0, 14);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STYLES.map(({ kind, label, example, icon: Icon }) => (
          <button
            key={kind}
            type="button"
            onClick={() => scheme.kind !== kind && onChange(convertUnitScheme(scheme, kind, defaultPrefix))}
            className={cn(
              'flex flex-col items-start gap-0.5 rounded-xl border p-3 text-left transition-colors',
              scheme.kind === kind ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50'
            )}
            aria-pressed={scheme.kind === kind}
          >
            <Icon className="mb-1 h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-semibold">{label}</span>
            <span className="text-[11px] text-muted-foreground">{example}</span>
          </button>
        ))}
      </div>

      {scheme.kind === 'numbered' && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-prefix`} className="text-xs">Name before the number</Label>
            <Input
              id={`${idPrefix}-prefix`}
              value={scheme.prefix}
              maxLength={16}
              placeholder="e.g. Flat"
              onChange={(event) => onChange({ ...scheme, prefix: event.target.value })}
              className="h-10"
            />
          </div>
          <NumberField id={`${idPrefix}-count`} label="How many" value={scheme.count} min={1} max={MAX_UNITS_PER_PROPERTY} onChange={(count) => onChange({ ...scheme, count })} />
          <NumberField id={`${idPrefix}-start`} label="Start at" value={scheme.start} max={100000} onChange={(start) => onChange({ ...scheme, start })} />
          <label className="col-span-2 flex items-center gap-2 text-sm sm:col-span-3">
            <Checkbox checked={scheme.pad} onCheckedChange={(checked) => onChange({ ...scheme, pad: checked === true })} />
            Same number of digits (01, 02 … 10)
          </label>
        </div>
      )}

      {scheme.kind === 'blocks' && (
        <div className="grid grid-cols-2 gap-3">
          <NumberField id={`${idPrefix}-blocks`} label="Blocks (A, B, C…)" value={scheme.blocks} min={1} max={52} onChange={(blocks) => onChange({ ...scheme, blocks })} />
          <NumberField id={`${idPrefix}-per-block`} label="Units in each block" value={scheme.perBlock} min={1} max={500} onChange={(perBlock) => onChange({ ...scheme, perBlock })} />
        </div>
      )}

      {scheme.kind === 'floors' && (
        <div className="grid grid-cols-2 gap-3">
          <NumberField id={`${idPrefix}-floors`} label="Floors above ground" value={scheme.floors} max={200} onChange={(floors) => onChange({ ...scheme, floors })} />
          <NumberField id={`${idPrefix}-per-floor`} label="Units on each floor" value={scheme.perFloor} min={1} max={200} onChange={(perFloor) => onChange({ ...scheme, perFloor })} />
          <label className="col-span-2 flex items-center gap-2 text-sm">
            <Checkbox checked={scheme.ground} onCheckedChange={(checked) => onChange({ ...scheme, ground: checked === true })} />
            Include a ground floor (G01, G02…)
          </label>
        </div>
      )}

      {scheme.kind === 'custom' && (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-custom`} className="text-xs">One name per line, or separated by commas</Label>
          <Textarea
            id={`${idPrefix}-custom`}
            value={scheme.text}
            rows={5}
            placeholder={'Shop 1\nShop 2\nKiosk A\nWarehouse'}
            onChange={(event) => onChange({ ...scheme, text: event.target.value })}
          />
        </div>
      )}

      <div className="rounded-xl border border-dashed bg-muted/30 p-3">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {labels.length} unit{labels.length === 1 ? '' : 's'}
        </p>
        {labels.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {preview.map((label) => (
              <span key={label} className="rounded-md border bg-background px-2 py-0.5 text-xs font-medium">
                {label}
              </span>
            ))}
            {labels.length > preview.length && (
              <span className="px-1 py-0.5 text-xs text-muted-foreground">and {labels.length - preview.length} more</span>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">No units yet.</p>
        )}
      </div>
    </div>
  );
}
