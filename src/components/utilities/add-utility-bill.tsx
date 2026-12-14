'use client';

import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import { CalendarIcon, Gauge, Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useProperties } from '@/components/properties/property-provider';
import { useTenants } from '@/components/tenants/tenant-provider';
import { useToast } from '@/hooks/use-toast';
import { propertyVocabulary } from '@/lib/property-vocabulary';
import type { UtilitySplitMethod, UtilityType } from '@/lib/types';
import {
  calculateUtilitySplit,
  defaultReadingUnit,
  evaluateMeterReadings,
  suggestPreviousMeterState,
} from '@/lib/utilities';
import { cn } from '@/lib/utils';
import { useUtility } from './utility-provider';

const utilityTypes = ['Water', 'Electricity', 'Garbage', 'Security', 'Internet', 'Other'] as const;
const splitMethods = ['landlord', 'equal_occupied_units', 'equal_all_units', 'equal_tenants'] as const;

const formSchema = z.object({
  propertyId: z.string().min(1, 'Please select a property.'),
  utilityType: z.enum(utilityTypes),
  amount: z.coerce.number().min(0, 'Amount must be zero or positive.'),
  billingPeriodStart: z.date({ required_error: 'Start date is required.' }),
  billingPeriodEnd: z.date({ required_error: 'End date is required.' }),
  dueDate: z.date({ required_error: 'Due date is required.' }),
  meterNumber: z.string().max(60).optional(),
  previousReading: z.string().optional(),
  currentReading: z.string().optional(),
  splitMethod: z.enum(splitMethods),
  notes: z.string().max(300).optional(),
});

type FormData = z.infer<typeof formSchema>;

export function AddUtilityBill({ children, propertyId }: { children?: React.ReactNode; propertyId?: string }) {
  const [open, setOpen] = useState(false);
  const [readingError, setReadingError] = useState('');
  const { utilityBills, addUtilityBill, isInitialized } = useUtility();
  const { properties, isInitialized: propertiesReady } = useProperties();
  const { tenants } = useTenants();
  const { toast } = useToast();

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      propertyId: propertyId || '',
      utilityType: 'Electricity',
      amount: 0,
      meterNumber: '',
      previousReading: '',
      currentReading: '',
      splitMethod: 'landlord',
      notes: '',
    },
  });

  const watchedPropertyId = form.watch('propertyId');
  const watchedUtilityType = form.watch('utilityType') as UtilityType;
  const watchedAmount = form.watch('amount');
  const watchedPrev = form.watch('previousReading');
  const watchedCurr = form.watch('currentReading');
  const watchedSplit = form.watch('splitMethod') as UtilitySplitMethod;

  const selectedProperty = useMemo(
    () => properties.find((p) => p.id === watchedPropertyId),
    [properties, watchedPropertyId]
  );
  const vocab = useMemo(() => propertyVocabulary(selectedProperty), [selectedProperty]);
  const readingUnit = defaultReadingUnit(watchedUtilityType);

  useEffect(() => {
    if (open) {
      const startPropId = propertyId || properties[0]?.id || '';
      const suggestion = startPropId
        ? suggestPreviousMeterState(startPropId, 'Electricity', utilityBills)
        : { meterNumber: '', previousReading: undefined };
      form.reset({
        propertyId: startPropId,
        utilityType: 'Electricity',
        amount: 0,
        billingPeriodStart: new Date(),
        billingPeriodEnd: new Date(),
        dueDate: new Date(),
        meterNumber: suggestion.meterNumber,
        previousReading: suggestion.previousReading !== undefined ? String(suggestion.previousReading) : '',
        currentReading: '',
        splitMethod: 'landlord',
        notes: '',
      });
      setReadingError('');
    }
  }, [open, propertyId, properties, utilityBills, form]);

  // Pre-fill meter number & previous reading when switching property or utility type.
  useEffect(() => {
    if (!open || !watchedPropertyId) return;
    const suggestion = suggestPreviousMeterState(watchedPropertyId, watchedUtilityType, utilityBills);
    form.setValue('meterNumber', suggestion.meterNumber);
    form.setValue('previousReading', suggestion.previousReading !== undefined ? String(suggestion.previousReading) : '');
    form.setValue('currentReading', '');
    setReadingError('');
  }, [open, watchedPropertyId, watchedUtilityType, utilityBills, form]);

  const meterPreview = useMemo(
    () =>
      evaluateMeterReadings({
        utilityType: watchedUtilityType,
        previousReading: watchedPrev,
        currentReading: watchedCurr,
        amountKwacha: Number(watchedAmount) || 0,
      }),
    [watchedUtilityType, watchedPrev, watchedCurr, watchedAmount]
  );

  const splitPreview = useMemo(
    () =>
      calculateUtilitySplit(
        {
          propertyId: watchedPropertyId,
          amount: Number(watchedAmount) || 0,
          splitMethod: watchedSplit,
        },
        selectedProperty,
        tenants
      ),
    [watchedPropertyId, watchedAmount, watchedSplit, selectedProperty, tenants]
  );

  async function onSubmit(values: FormData) {
    if (!selectedProperty) {
      toast({ variant: 'destructive', title: 'Error', description: 'Selected property not found.' });
      return;
    }

    const meterCheck = evaluateMeterReadings({
      utilityType: values.utilityType,
      previousReading: values.previousReading,
      currentReading: values.currentReading,
      amountKwacha: values.amount,
    });
    if (!meterCheck.ok) {
      setReadingError(meterCheck.error);
      return;
    }
    setReadingError('');

    await addUtilityBill({
      propertyId: values.propertyId,
      propertyName: selectedProperty.name,
      utilityType: values.utilityType,
      amount: values.amount,
      billingPeriodStart: values.billingPeriodStart.toISOString(),
      billingPeriodEnd: values.billingPeriodEnd.toISOString(),
      dueDate: values.dueDate.toISOString(),
      splitMethod: values.splitMethod,
      ...(values.meterNumber?.trim() ? { meterNumber: values.meterNumber.trim() } : {}),
      ...(meterCheck.consumption !== null
        ? {
            previousReading: Number(values.previousReading),
            currentReading: Number(values.currentReading),
            consumption: meterCheck.consumption,
            ...(meterCheck.unit ? { readingUnit: meterCheck.unit } : {}),
          }
        : {}),
      ...(values.notes?.trim() ? { notes: values.notes.trim() } : {}),
    });

    toast({
      title: 'Utility Bill Added!',
      description: `${values.utilityType} bill for ${selectedProperty.name} has been recorded.`,
    });

    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {children ? (
        <DialogTrigger asChild>{children}</DialogTrigger>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <Plus className="mr-2 h-4 w-4" /> Add Bill
        </Button>
      )}
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add Utility Bill</DialogTitle>
          <DialogDescription>
            Record a utility bill, optional meter readings, and how the cost is shared across this property.
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[75vh]">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 px-1">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="propertyId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Property</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value} disabled={Boolean(propertyId)}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select a property" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {properties.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="utilityType"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Utility Type</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select a type" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {utilityTypes.map((type) => (
                            <SelectItem key={type} value={type}>
                              {type}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="amount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Total Bill Amount (ZMW)</FormLabel>
                    <FormControl>
                      <Input type="number" inputMode="decimal" placeholder="0.00" {...field} value={field.value || ''} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Meter readings for Electricity (kWh) & Water (m³) */}
              {readingUnit && (
                <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    <Gauge className="h-3.5 w-3.5 text-primary" /> Meter readings ({readingUnit}, optional)
                  </p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <FormField
                      control={form.control}
                      name="meterNumber"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-xs">Meter / Account No.</FormLabel>
                          <FormControl>
                            <Input placeholder="e.g. 042188912" className="h-9 bg-background" {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="previousReading"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-xs">Previous ({readingUnit})</FormLabel>
                          <FormControl>
                            <Input type="number" inputMode="decimal" placeholder="0" className="h-9 bg-background" {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="currentReading"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-xs">Current ({readingUnit})</FormLabel>
                          <FormControl>
                            <Input type="number" inputMode="decimal" placeholder="0" className="h-9 bg-background" {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </div>
                  {readingError && <p className="text-xs font-medium text-destructive">{readingError}</p>}
                  {meterPreview.ok && meterPreview.consumption !== null && (
                    <p className="text-xs font-medium text-foreground">
                      Usage: <strong>{meterPreview.consumption.toLocaleString()} {readingUnit}</strong>
                      {meterPreview.ratePerUnit !== null ? ` · Effective rate K${meterPreview.ratePerUnit}/${readingUnit}` : ''}
                    </p>
                  )}
                </div>
              )}

              {/* Cost split across units / tenants */}
              <FormField
                control={form.control}
                name="splitMethod"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>How is this bill shared?</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="landlord">Owner covers full bill</SelectItem>
                        <SelectItem value="equal_occupied_units">
                          Split equally across occupied {vocab.unitPluralLower}
                        </SelectItem>
                        <SelectItem value="equal_all_units">
                          Split equally across all {vocab.unitPluralLower}
                        </SelectItem>
                        <SelectItem value="equal_tenants">
                          Split equally per {vocab.supportsBedSpaces ? 'bed space / tenant' : vocab.occupantLower}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    {watchedSplit !== 'landlord' && Number(watchedAmount) > 0 && (
                      <p className="text-xs font-medium text-primary">{splitPreview.label}</p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="billingPeriodStart"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <FormLabel>Period Start</FormLabel>
                      <Popover>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button
                              variant="outline"
                              className={cn('pl-3 text-left font-normal', !field.value && 'text-muted-foreground')}
                            >
                              {field.value ? format(field.value, 'PPP') : <span>Pick a date</span>}
                              <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus />
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="billingPeriodEnd"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <FormLabel>Period End</FormLabel>
                      <Popover>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button
                              variant="outline"
                              className={cn('pl-3 text-left font-normal', !field.value && 'text-muted-foreground')}
                            >
                              {field.value ? format(field.value, 'PPP') : <span>Pick a date</span>}
                              <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus />
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="dueDate"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>Due Date</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            className={cn('pl-3 text-left font-normal', !field.value && 'text-muted-foreground')}
                          >
                            {field.value ? format(field.value, 'PPP') : <span>Pick a date</span>}
                            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <DialogFooter className="sticky bottom-0 bg-background py-4 px-1">
                <Button type="submit" disabled={!isInitialized || !propertiesReady}>
                  {(!isInitialized || !propertiesReady) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save Bill
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
