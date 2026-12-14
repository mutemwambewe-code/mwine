
'use client';

import { useState, useMemo, useEffect } from 'react';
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
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { CalendarIcon, Plus, Loader2, AlertCircle, CheckCircle2, Copy, MessageCircle } from 'lucide-react';
import { format } from 'date-fns';
import { useTenants } from './tenant-provider';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { useProperties } from '../properties/property-provider';
import { AddProperty } from '../properties/add-property';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';
import type { Property } from '@/lib/types';
import { ScrollArea } from '../ui/scroll-area';
import { countries } from '@/lib/countries';
import { Combobox } from '../ui/combobox';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { UnitPicker, hasNoFreeUnit } from './unit-picker';
import { occupancyByUnit, propertyUnits, tenantInProperty } from '@/lib/units';
import { propertyVocabulary } from '@/lib/property-vocabulary';
import { splitPhone } from '@/lib/requests/shared';
import { buildTenantPortalSignInUrl, buildTenantWelcomeMessage } from '@/lib/onboarding';
import { whatsappLink } from '@/lib/whatsapp';

const formSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters.'),
  email: z.string().email('Invalid email address.').optional().or(z.literal('')),
  countryCode: z.string().min(1, "Country code is required."),
  phone: z.string().min(1, 'Phone number is required.'),
  property: z.string().min(1, 'Please select a property.'),
  unit: z.string().min(1, 'Choose the unit this tenant rents.'),
  unitId: z.string().optional(),
  rentAmount: z.coerce.number().min(1, 'Rent amount must be positive.'),
  leaseStartDate: z.date({
    required_error: 'Lease start date is required.',
  }),
  leaseEndDate: z.date({
    required_error: 'Lease end date is required.',
  }),
}).refine(data => {
    const selectedCountry = countries.find(c => c.dial_code === data.countryCode);
    if (!selectedCountry) return false;
    const phoneDigits = data.phone.replace(/\D/g, '');
    return phoneDigits.length === selectedCountry.phone_length;
}, (data) => {
    const selectedCountry = countries.find(c => c.dial_code === data.countryCode);
    return {
        message: `Phone numbers in ${selectedCountry?.name || 'the selected country'} must have ${selectedCountry?.phone_length || 'a specific number of'} digits.`,
        path: ['phone'],
    };
});


type FormData = z.infer<typeof formSchema>;


// Internal component for the mobile date picker dialog
const MobileDatePicker = ({
  value,
  onChange,
  trigger,
}: {
  value: Date;
  onChange: (date?: Date) => void;
  trigger: React.ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="w-auto">
        <Calendar
          mode="single"
          selected={value}
          onSelect={(date) => {
            onChange(date);
            setOpen(false);
          }}
          initialFocus
        />
      </DialogContent>
    </Dialog>
  );
};


/** Details carried over from a rental application. The manager still sets the unit, rent and lease. */
export type TenantPrefill = { name: string; phone: string; email: string; propertyId: string };

type AddTenantProps = {
  children?: React.ReactNode;
  asChild?: boolean;
  className?: string;
  /** Set to control the dialog from outside (no trigger button is shown). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  prefill?: TenantPrefill;
  /** Called with the new tenant's ID once it is saved. */
  onAdded?: (tenantId: string) => void;
};

export function AddTenant({ children, asChild, className, open, onOpenChange, prefill, onAdded }: AddTenantProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { tenants, addTenant, isInitialized: tenantsReady } = useTenants();
  const { properties, isInitialized: propertiesReady } = useProperties();
  const { toast } = useToast();
  const [isMobile, setIsMobile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [welcomeInvite, setWelcomeInvite] = useState<{
    name: string;
    phone: string;
    propertyName: string;
    unitLabel: string;
    unitSingular: string;
  } | null>(null);

  const controlled = open !== undefined;
  const isDialogOpen = controlled ? open : searchParams.get('dialog') === 'add-tenant';

  const setDialogOpen = (open: boolean) => {
    if (controlled) {
      onOpenChange?.(open);
      return;
    }
    const newParams = new URLSearchParams(searchParams.toString());
    if (open) {
      newParams.set('dialog', 'add-tenant');
    } else {
      newParams.delete('dialog');
    }
    router.replace(`${pathname}?${newParams.toString()}`);
  };


  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const isProviderReady = tenantsReady && propertiesReady;
  
  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      email: '',
      countryCode: "+260",
      phone: '',
      property: '',
      unit: '',
      rentAmount: 0,
    },
  });

  const selectedPropertyName = form.watch('property');
  const selectedCountryCode = form.watch('countryCode');

  const selectedProperty = useMemo(() => {
    return properties.find(p => p.name === selectedPropertyName);
  }, [properties, selectedPropertyName]);
  
  const selectedCountry = useMemo(() => {
    return countries.find(c => c.dial_code === selectedCountryCode);
  }, [selectedCountryCode]);

  const isPropertyFull = useMemo(() => {
    if (!selectedProperty) return false;
    if (propertyUnits(selectedProperty)) return hasNoFreeUnit(selectedProperty, tenants);
    const tenantsInProperty = tenants.filter((t) => tenantInProperty(t, selectedProperty)).length;
    return tenantsInProperty >= selectedProperty.units;
  }, [tenants, selectedProperty]);

  // A unit belongs to one property, so changing property clears the unit.
  useEffect(() => {
    form.setValue('unit', '');
    form.setValue('unitId', undefined);
  }, [selectedPropertyName, form]);

  // Opening with an application fills in who they are; the manager sets the unit, rent and lease.
  useEffect(() => {
    if (!isDialogOpen || !prefill) return;
    const { dialCode, local } = splitPhone(prefill.phone, countries.map((c) => c.dial_code));
    form.reset({
      name: prefill.name,
      email: prefill.email,
      countryCode: countries.some((c) => c.dial_code === dialCode) ? dialCode : '+260',
      phone: local,
      property: properties.find((p) => p.id === prefill.propertyId)?.name ?? '',
      unit: '',
      rentAmount: 0,
    });
    // Only when the dialog opens for a new application.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDialogOpen, prefill]);

  async function onSubmit(values: FormData) {
    if (saving) return;
    if (isPropertyFull) {
        toast({
            variant: "destructive",
            title: "Property is Full",
            description: `Cannot add more tenants to ${selectedProperty?.name}.`,
        });
        return;
    }
    const phoneDigits = values.phone.replace(/\D/g, '');
    const { unitId, ...rest } = values;
    const tenantData = {
        ...rest,
        ...(unitId ? { unitId } : {}),
        propertyId: selectedProperty?.id,
        phone: `${values.countryCode}${phoneDigits}`,
        email: values.email || '',
        leaseStartDate: format(values.leaseStartDate, 'yyyy-MM-dd'),
        leaseEndDate: format(values.leaseEndDate, 'yyyy-MM-dd'),
    }
    setSaving(true);
    try {
      const tenantId = await addTenant(tenantData);
      if (!tenantId) throw new Error('Tenant not saved');
      const vocabForInvite = propertyVocabulary(selectedProperty);
      const savedInvite = {
        name: values.name,
        phone: tenantData.phone,
        propertyName: values.property,
        unitLabel: values.unit,
        unitSingular: vocabForInvite.unitSingular,
      };
      toast({
        title: 'Tenant Added!',
        description: `${values.name} has been added to your tenant list.`,
      });
      setDialogOpen(false);
      form.reset();
      onAdded?.(tenantId);
      setWelcomeInvite(savedInvite);
    } catch {
      toast({ variant: 'destructive', title: 'Tenant not added', description: 'Check your connection and try again.' });
    } finally {
      setSaving(false);
    }
  }
  
  const handlePropertyAdded = (newProperty: Property) => {
    form.setValue('property', newProperty.name);
  }

  const DatePicker = ({ field, disabled }: { field: any, disabled?: (date: Date) => boolean }) => {
    const triggerButton = (
      <Button
        variant={'outline'}
        className={cn('pl-3 text-left font-normal w-full', !field.value && 'text-muted-foreground')}
      >
        {field.value ? format(field.value, 'PPP') : <span>Pick a date</span>}
        <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
      </Button>
    );

    if (isMobile) {
      return <MobileDatePicker value={field.value} onChange={field.onChange} trigger={triggerButton} />;
    }

    return (
      <Popover>
        <PopoverTrigger asChild>{triggerButton}</PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar mode="single" selected={field.value} onSelect={field.onChange} disabled={disabled} initialFocus />
        </PopoverContent>
      </Popover>
    );
  };


  const inviteOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://assetta.site';
  const inviteMessage = welcomeInvite
    ? buildTenantWelcomeMessage({
        tenantName: welcomeInvite.name,
        propertyName: welcomeInvite.propertyName,
        unitLabel: welcomeInvite.unitLabel,
        unitSingular: welcomeInvite.unitSingular,
        baseOrigin: inviteOrigin,
        phone: welcomeInvite.phone,
      })
    : '';
  const inviteWhatsappUrl = welcomeInvite ? whatsappLink(welcomeInvite.phone, inviteMessage) : null;
  const invitePortalUrl = welcomeInvite ? buildTenantPortalSignInUrl(inviteOrigin, welcomeInvite.phone) : '';

  return (
    <>
    <Dialog open={isDialogOpen} onOpenChange={setDialogOpen}>
        {controlled && !children ? null : children ? (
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
                <Plus className="mr-2" /> Add Tenant
            </button>
        )}
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add New Tenant</DialogTitle>
          <DialogDescription>Enter the details of the new tenant below.</DialogDescription>
        </DialogHeader>
        
        <ScrollArea className="max-h-[70vh]">
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 px-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                        <FormItem>
                        <FormLabel>Full Name</FormLabel>
                        <FormControl>
                            <Input placeholder="e.g. John Doe" {...field} />
                        </FormControl>
                        <FormMessage />
                        </FormItem>
                    )}
                    />
                    <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                        <FormItem>
                        <FormLabel>Email (Optional)</FormLabel>
                        <FormControl>
                            <Input placeholder="email@example.com" {...field} />
                        </FormControl>
                        <FormMessage />
                        </FormItem>
                    )}
                    />
                </div>
                    
                <div className="col-span-2">
                    <FormLabel>Phone Number</FormLabel>
                    <div className="flex gap-2 mt-2">
                        <FormField
                            control={form.control}
                            name="countryCode"
                            render={({ field }) => (
                                <FormItem className="w-[150px]">
                                    <Combobox
                                        items={countries.map(c => ({ value: c.dial_code, label: `${c.flag} ${c.name} (${c.dial_code})`}))}
                                        value={field.value}
                                        onChange={field.onChange}
                                        placeholder="Code"
                                        searchPlaceholder="Search country..."
                                    />
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="phone"
                            render={({ field }) => (
                                <FormItem className="flex-1">
                                    <FormControl>
                                        <Input 
                                        placeholder={selectedCountry?.phone_format || '977 123 456'} 
                                        {...field}
                                        onChange={(e) => {
                                            const digitsOnly = e.target.value.replace(/\D/g, '');
                                            if (selectedCountry && digitsOnly.length > selectedCountry.phone_length) {
                                                field.onChange(digitsOnly.slice(0, selectedCountry.phone_length));
                                            } else {
                                                field.onChange(e.target.value);
                                            }
                                        }}
                                        />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                    </div>
                </div>

                {properties.length > 0 ? (
                    <FormField
                    control={form.control}
                    name="property"
                    render={({ field }) => (
                        <FormItem>
                        <FormLabel>Property</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value} value={field.value}>
                            <FormControl>
                            <SelectTrigger>
                                <SelectValue placeholder="Select a property" />
                            </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                            {properties.map(p => {
                              const filled = propertyUnits(p) ? occupancyByUnit(p, tenants).size : tenants.filter((t) => tenantInProperty(t, p)).length;
                              return <SelectItem key={p.id} value={p.name}>{p.name} ({filled}/{p.units})</SelectItem>;
                            })}
                            </SelectContent>
                        </Select>
                        <FormMessage />
                        </FormItem>
                    )}
                    />
                ) : (
                    <Alert>
                        <AlertTitle>No Properties Found</AlertTitle>
                        <AlertDescription className='flex flex-col gap-2'>
                            You need to add a property before you can add a tenant.
                            <AddProperty onPropertyAdded={handlePropertyAdded}>
                                <Button size='sm'>
                                    <Plus className='mr-2' />
                                    Add a Property
                                </Button>
                            </AddProperty>
                        </AlertDescription>
                    </Alert>
                )}

                {isPropertyFull && selectedProperty && (
                    <Alert variant="destructive">
                        <AlertCircle className="h-4 w-4" />
                        <AlertTitle>Property Full</AlertTitle>
                        <AlertDescription>
                            Every {propertyVocabulary(selectedProperty).unitLower} in {selectedProperty.name} is occupied. Add a{' '}
                            {propertyVocabulary(selectedProperty).unitLower} on the property&apos;s page, or move a{' '}
                            {propertyVocabulary(selectedProperty).occupantLower} out first.
                        </AlertDescription>
                    </Alert>
                )}

                <div className="grid grid-cols-2 gap-4">
                    <FormField
                    control={form.control}
                    name="unit"
                    render={({ field }) => (
                        <FormItem>
                        <FormLabel>{selectedProperty ? propertyVocabulary(selectedProperty).unitSingular : 'Unit'}</FormLabel>
                        <UnitPicker
                            property={selectedProperty}
                            tenants={tenants}
                            unitId={form.watch('unitId')}
                            label={field.value}
                            onChange={(unitId, label) => {
                                form.setValue('unitId', unitId);
                                field.onChange(label);
                            }}
                        />
                        <FormMessage />
                        </FormItem>
                    )}
                    />
                    <FormField
                    control={form.control}
                    name="rentAmount"
                    render={({ field }) => (
                        <FormItem>
                        <FormLabel>
                          {selectedProperty ? `${propertyVocabulary(selectedProperty).chargeLabel} (ZMW)` : 'Rent Amount (ZMW)'}
                        </FormLabel>
                        <FormControl>
                            <Input type="number" inputMode="decimal" placeholder="0.00" {...field} value={field.value || ''} />
                        </FormControl>
                        <FormMessage />
                        </FormItem>
                    )}
                    />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                    <FormField
                        control={form.control}
                        name="leaseStartDate"
                        render={({ field }) => (
                            <FormItem className="flex flex-col">
                                <FormLabel>Lease Start</FormLabel>
                                <FormControl>
                                    <DatePicker field={field} disabled={(date) => date > new Date() || date < new Date('1900-01-01')} />
                                </FormControl>
                                <FormMessage />
                            </FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="leaseEndDate"
                        render={({ field }) => (
                            <FormItem className="flex flex-col">
                            <FormLabel>Lease End</FormLabel>
                               <FormControl>
                                    <DatePicker field={field} />
                                </FormControl>
                            <FormMessage />
                            </FormItem>
                        )}
                    />
                </div>

                <DialogFooter className="sticky bottom-0 bg-background py-4 px-1">
                  <Button type="submit" disabled={!isProviderReady || properties.length === 0 || isPropertyFull || saving}>
                    {(!isProviderReady || saving) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Save Tenant
                  </Button>
                </DialogFooter>
              </form>
            </Form>
          </ScrollArea>
        
      </DialogContent>
    </Dialog>

    <Dialog open={welcomeInvite !== null} onOpenChange={(nextOpen) => !nextOpen && setWelcomeInvite(null)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2 text-emerald-600">
            <CheckCircle2 className="h-5 w-5" />
            <span className="text-xs font-bold uppercase tracking-wider">Ready for onboarding</span>
          </div>
          <DialogTitle>Invite {welcomeInvite?.name.split(' ')[0]} to the Tenant Portal</DialogTitle>
          <DialogDescription>
            Send a direct sign-in link so {welcomeInvite?.name} can view their rent balance, your official payment
            details, receipts, and request repairs with their phone number — no password required.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
          {inviteMessage}
        </div>
        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {inviteWhatsappUrl && (
              <Button asChild>
                <a
                  href={inviteWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setWelcomeInvite(null)}
                >
                  <MessageCircle className="mr-2 h-4 w-4" />
                  Send via WhatsApp
                </a>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(invitePortalUrl);
                toast({ title: 'Portal sign-in link copied' });
              }}
            >
              <Copy className="mr-2 h-4 w-4" />
              Copy Link
            </Button>
          </div>
          <Button type="button" variant="ghost" onClick={() => setWelcomeInvite(null)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
