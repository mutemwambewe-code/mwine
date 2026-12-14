'use client';

import { useEffect, useMemo, useState } from 'react';
import { UnitNamingFields } from './unit-naming';
import { useUnitAllowance } from '@/components/billing/unit-allowance';
import {
  ALL_PROPERTY_TYPE_VALUES,
  DEFAULT_UNIT_PREFIXES,
  PROPERTY_TYPE_OPTIONS,
  cleanCustomVocabulary,
  propertyVocabulary,
  sanitizeUnitCapacity,
  unitCountLabel,
} from '@/lib/property-vocabulary';
import { defaultScheme, defaultUnitPrefix, generateUnitLabels, makeUnits, type UnitScheme } from '@/lib/units';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useProperties } from './property-provider';
import { useToast } from '@/hooks/use-toast';
import type { Property } from '@/lib/types';
import { AlertTriangle, BedDouble, Check, Loader2, Plus } from 'lucide-react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { formatNumber } from '@/lib/pricing';

const formSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters.'),
  location: z.string().min(2, 'Location must be at least 2 characters.'),
  type: z.enum(ALL_PROPERTY_TYPE_VALUES),
});

type FormData = z.infer<typeof formSchema>;

export function AddProperty({
  children,
  onPropertyAdded,
  asChild,
  className,
}: {
  children?: React.ReactNode;
  onPropertyAdded?: (newProperty: Property) => void;
  asChild?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { addProperty, isInitialized } = useProperties();
  const { toast } = useToast();

  const isDialogOpen = searchParams.get('dialog') === 'add-property';

  const setDialogOpen = (open: boolean) => {
    const newParams = new URLSearchParams(searchParams.toString());
    if (open) {
      newParams.set('dialog', 'add-property');
    } else {
      newParams.delete('dialog');
    }
    router.replace(`${pathname}?${newParams.toString()}`);
  };

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      location: '',
      type: 'Apartment Complex',
    },
  });

  const propertyType = form.watch('type');
  const [customUnitSingular, setCustomUnitSingular] = useState('');
  const [customOccupantSingular, setCustomOccupantSingular] = useState('');
  const [bedSpacesInput, setBedSpacesInput] = useState('');
  const [skipBedSpacesWarning, setSkipBedSpacesWarning] = useState(false);

  const customVocabulary = useMemo(
    () =>
      propertyType === 'Other'
        ? cleanCustomVocabulary({ unitSingular: customUnitSingular, occupantSingular: customOccupantSingular })
        : undefined,
    [propertyType, customUnitSingular, customOccupantSingular]
  );

  const vocab = useMemo(
    () => propertyVocabulary({ type: propertyType, customVocabulary }),
    [propertyType, customVocabulary]
  );

  const [scheme, setScheme] = useState<UnitScheme>(() => defaultScheme('Apartment Complex', 10));
  const [unitError, setUnitError] = useState('');

  // Follow the property type with the usual word for its units ("Room", "Apartment", "Shop"),
  // unless the landlord has typed their own.
  useEffect(() => {
    const nextPrefix = defaultUnitPrefix(propertyType, customVocabulary);
    setScheme((current) => {
      if (current.kind !== 'numbered') return current;
      const trimmed = current.prefix.trim();
      const isDefaultWord = DEFAULT_UNIT_PREFIXES.includes(trimmed);
      return isDefaultWord ? { ...current, prefix: nextPrefix } : current;
    });
    setSkipBedSpacesWarning(false);
  }, [propertyType, customVocabulary]);

  const { current: currentAccountUnits, limit: accountUnitLimit, ensureRoomFor } = useUnitAllowance();
  const previewLabels = useMemo(() => generateUnitLabels(scheme), [scheme]);
  const newAccountTotal = currentAccountUnits + previewLabels.length;
  const exceedsLimit = accountUnitLimit !== null && newAccountTotal > accountUnitLimit;

  function commitProperty(values: FormData) {
    const labels = generateUnitLabels(scheme);
    if (labels.length === 0) {
      setUnitError(`Add at least one ${vocab.unitLower}.`);
      return;
    }
    setUnitError('');
    // A paid plan covers a set number of units: offer to grow it rather than go over.
    if (!ensureRoomFor(labels.length)) return;

    const capacity = vocab.supportsBedSpaces ? sanitizeUnitCapacity(bedSpacesInput) : undefined;
    const unitList = makeUnits(labels, [], capacity);
    const payload: Omit<Property, 'id' | 'occupied'> = {
      ...values,
      units: unitList.length,
      unitList,
      ...(customVocabulary ? { customVocabulary } : {}),
    };

    const newProperty = addProperty(payload);

    if (newProperty) {
      toast({
        title: 'Property Added!',
        description: `${values.name} (${unitCountLabel(vocab, unitList.length)}) has been added to your portfolio.`,
      });
      if (onPropertyAdded) {
        onPropertyAdded(newProperty);
      }
    } else {
      toast({
        variant: 'destructive',
        title: 'Failed to Add Property',
        description: 'Could not add property. Please try again later.',
      });
    }

    setDialogOpen(false);
    form.reset();
    setCustomUnitSingular('');
    setCustomOccupantSingular('');
    setBedSpacesInput('');
    setSkipBedSpacesWarning(false);
    setScheme(defaultScheme('Apartment Complex', 10));
  }

  function onSubmit(values: FormData) {
    const labels = generateUnitLabels(scheme);
    if (labels.length === 0) {
      setUnitError(`Add at least one ${vocab.unitLower}.`);
      return;
    }
    setUnitError('');

    // Boarding house bed spaces are optional but recommended; confirm once before skipping.
    if (vocab.supportsBedSpaces && !sanitizeUnitCapacity(bedSpacesInput) && !skipBedSpacesWarning) {
      setSkipBedSpacesWarning(true);
      return;
    }

    commitProperty(values);
  }

  return (
    <Dialog open={isDialogOpen} onOpenChange={setDialogOpen}>
      {children ? (
        <div onClick={() => setDialogOpen(true)}>{children}</div>
      ) : (
        <button
          onClick={() => setDialogOpen(true)}
          className={cn(
            'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
            asChild ? '' : 'bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2',
            className
          )}
        >
          <Plus className="mr-2" /> Add Property
        </button>
      )}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Add New Property</DialogTitle>
          <DialogDescription>
            Start by choosing the property type. Wording inside this property—and its messages, invoices and QR
            codes—adapts automatically.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            {/* Step 1: Choose the property type */}
            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>1. What kind of property is this?</FormLabel>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Property type">
                    {PROPERTY_TYPE_OPTIONS.map((option) => {
                      const selected = field.value === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => field.onChange(option.value)}
                          className={cn(
                            'flex items-start justify-between gap-2 rounded-lg border p-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            selected
                              ? 'border-primary bg-primary/5 ring-1 ring-primary'
                              : 'border-border hover:border-foreground/30'
                          )}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold leading-tight">{option.label}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {option.unitPlural} · {option.occupantDisplay}
                            </p>
                          </div>
                          {selected && <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />}
                        </button>
                      );
                    })}
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            {propertyType === 'Other' && (
              <div className="grid gap-3 rounded-lg border border-border bg-muted/40 p-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="custom-unit-word" className="text-xs font-semibold text-foreground">
                    What do you call one unit?
                  </label>
                  <Input
                    id="custom-unit-word"
                    value={customUnitSingular}
                    maxLength={24}
                    onChange={(e) => setCustomUnitSingular(e.target.value)}
                    placeholder="e.g. Stall, Cottage, Suite"
                    className="mt-1 h-9 bg-background"
                  />
                </div>
                <div>
                  <label htmlFor="custom-occupant-word" className="text-xs font-semibold text-foreground">
                    What do you call an occupant?
                  </label>
                  <Input
                    id="custom-occupant-word"
                    value={customOccupantSingular}
                    maxLength={24}
                    onChange={(e) => setCustomOccupantSingular(e.target.value)}
                    placeholder="e.g. Tenant, Guest, Member"
                    className="mt-1 h-9 bg-background"
                  />
                </div>
              </div>
            )}

            {/* Step 2: Property details */}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Property Name</FormLabel>
                    <FormControl>
                      <Input placeholder="e.g. Kalingalinga Complex" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="location"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Location</FormLabel>
                    <FormControl>
                      <Input placeholder="e.g. Lusaka" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Adaptive units section */}
            <div className="space-y-2">
              <p className="text-sm font-medium">{vocab.unitPlural}</p>
              <p className="text-xs text-muted-foreground">
                Name each {vocab.unitLower} once. {vocab.occupantPlural}, invoices, reminders and QR codes for this
                property will use these names.
              </p>
              <UnitNamingFields
                scheme={scheme}
                onChange={setScheme}
                defaultPrefix={vocab.defaultPrefix}
                idPrefix="add-units"
              />
              {unitError && <p className="text-sm font-medium text-destructive">{unitError}</p>}
            </div>

            {/* Boarding house optional bed spaces per room */}
            {vocab.supportsBedSpaces && (
              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <label htmlFor="boarding-bed-spaces" className="flex items-center gap-1.5 text-sm font-semibold">
                      <BedDouble className="h-4 w-4 text-primary" aria-hidden />
                      Bed spaces per room (optional, recommended)
                    </label>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Set how many students or tenants share each room (e.g. 2 or 4). You can adjust individual rooms
                      later. Mwine bills per room only — never per bed space.
                    </p>
                  </div>
                  <Input
                    id="boarding-bed-spaces"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={50}
                    value={bedSpacesInput}
                    onChange={(e) => {
                      setBedSpacesInput(e.target.value);
                      if (e.target.value.trim()) setSkipBedSpacesWarning(false);
                    }}
                    placeholder="e.g. 2"
                    className="h-9 w-24 shrink-0 bg-background text-right font-semibold"
                  />
                </div>

                {skipBedSpacesWarning && (
                  <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      Are you sure you want to skip bed spaces?
                    </p>
                    <p className="mt-1 leading-relaxed">
                      Skipping bed spaces can limit room occupancy tracking and shared-room payment checks. You can
                      always add bed spaces later from each room&apos;s settings.
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 bg-background"
                        onClick={() => {
                          setSkipBedSpacesWarning(false);
                          document.getElementById('boarding-bed-spaces')?.focus();
                        }}
                      >
                        Add bed spaces
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="h-8"
                        onClick={() => form.handleSubmit(commitProperty)()}
                      >
                        Confirm and continue
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Unit allowance preview before confirming */}
            <div
              className={cn(
                'rounded-lg border p-3 text-xs',
                exceedsLimit
                  ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100'
                  : 'border-border bg-muted/30 text-muted-foreground'
              )}
            >
              <p className="font-semibold text-foreground">
                Account total after saving: {formatNumber(newAccountTotal)} billable{' '}
                {newAccountTotal === 1 ? 'unit' : 'units'}
                {accountUnitLimit !== null ? ` (plan covers ${formatNumber(accountUnitLimit)})` : ''}
              </p>
              {exceedsLimit ? (
                <p className="mt-1">
                  This goes {formatNumber(newAccountTotal - (accountUnitLimit ?? 0))} past your current plan allowance.
                  Saving will let you grow your plan to {formatNumber(newAccountTotal)} units first.
                </p>
              ) : (
                <p className="mt-1">
                  Adding {unitCountLabel(vocab, previewLabels.length)} to this property
                  {vocab.supportsBedSpaces ? ' (counted by room, not bed space).' : '.'}
                </p>
              )}
            </div>

            <DialogFooter>
              <Button type="submit" disabled={!isInitialized}>
                {!isInitialized && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Property
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
