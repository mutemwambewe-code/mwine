'use client';

import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format, parseISO } from 'date-fns';
import { CalendarIcon, Gauge, Loader2 } from 'lucide-react';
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
import type { UtilityBill, UtilitySplitMethod, UtilityType } from '@/lib/types';
import { calculateUtilitySplit, defaultReadingUnit, evaluateMeterReadings } from '@/lib/utilities';
import { cn } from '@/lib/utils';
import { useUtility } from './utility-provider';

const utilityTypes = ['Water', 'Electricity', 'Garbage', 'Security', 'Internet', 'Other'] as const;
const statusTypes = ['Paid', 'Pending', 'Overdue'] as const;
const splitMethods = ['landlord', 'equal_occupied_units', 'equal_all_units', 'equal_tenants'] as const;

const formSchema = z.object({
  propertyId: z.string().min(1, 'Please select a property.'),
  utilityType: z.enum(utilityTypes),
  amount: z.coerce.number().min(0, 'Amount must be zero or positive.'),
  billingPeriodStart: z.date({ required_error: 'Start date is required.' }),
  billingPeriodEnd: z.date({ required_error: 'End date is required.' }),
  dueDate: z.date({ required_error: 'Due date is required.' }),
  status: z.enum(statusTypes),
  meterNumber: z.string().max(60).optional(),
  previousReading: z.string().optional(),
  currentReading: z.string().optional(),
  splitMethod: z.enum(splitMethods),
  notes: z.string().max(300).optional(),
});

type FormData = z.infer<typeof formSchema>;

interface EditUtilityBillProps {
  bill: UtilityBill;
  children: React.ReactNode;
}

export function EditUtilityBill({ bill, children }: EditUtilityBillProps) {
  const [open, setOpen] = useState(false);
  const [readingError, setReadingError] = useState('');
  const { updateUtilityBill, isInitialized } = useUtility();
  const { properties, isInitialized: propertiesReady } = useProperties();
  const { tenants } = useTenants();
  const { toast } = useToast();

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      propertyId: bill.propertyId,
      utilityType: bill.utilityType,
      amount: bill.amount,
      billingPeriodStart: parseISO(bill.billingPeriodStart),
      billingPeriodEnd: parseISO(bill.billingPeriodEnd),
      dueDate: parseISO(bill.dueDate),
      status: bill.status,
      meterNumber: bill.meterNumber ?? '',
      previousReading: bill.previousReading !== undefined ? String(bill.previousReading) : '',
      currentReading: bill.currentReading !== undefined ? String(bill.currentReading) : '',
      splitMethod: bill.splitMethod ?? 'landlord',
      notes: bill.notes ?? '',
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        propertyId: bill.propertyId,
        utilityType: bill.utilityType,
        amount: bill.amount,
        billingPeriodStart: parseISO(bill.billingPeriodStart),
        billingPeriodEnd: parseISO(bill.billingPeriodEnd),
        dueDate: parseISO(bill.dueDate),
        status: bill.status,
        meterNumber: bill.meterNumber ?? '',
        previousReading: bill.previousReading !== undefined ? String(bill.previousReading) : '',
        currentReading: bill.currentReading !== undefined ? String(bill.currentReading) : '',
        splitMethod: bill.splitMethod ?? 'landlord',
        notes: bill.notes ?? '',
      });
      setReadingError('');
    }
  }, [open, bill, form]);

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

    const { meterNumber: _m, previousReading: _p, currentReading: _c, consumption: _con, readingUnit: _u, notes: _n, ...baseBill } = bill;

    const updatedBill: UtilityBill = {
      ...baseBill,
      propertyId: values.propertyId,
      propertyName: selectedProperty.name,
      utilityType: values.utilityType,
      amount: values.amount,
      billingPeriodStart: values.billingPeriodStart.toISOString(),
      billingPeriodEnd: values.billingPeriodEnd.toISOString(),
      dueDate: values.dueDate.toISOString(),
      status: values.status,
      splitMethod: values.splitMethod,
      ...(values.status === 'Paid' && !bill.paidDate ? { paidDate: new Date().toISOString() } : {}),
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
    };

    await updateUtilityBill(updatedBill);

    toast({
      title: 'Utility Bill Updated!',
      description: `The bill for ${selectedProperty.name} has been updated.`,
    });

    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit Utility Bill</DialogTitle>
          <DialogDescription>Update the bill details, meter readings, cost split or payment status.</DialogDescription>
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
                      <Select onValueChange={field.onChange} value={field.value}>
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

              <div className="grid gap-4 sm:grid-cols-2">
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
                <FormField
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Payment Status</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Set payment status" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {statusTypes.map((type) => (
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
                  Save Changes
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
