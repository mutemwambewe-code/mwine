'use client';

import { useEffect, useMemo, useState } from 'react';
import { addYears, format } from 'date-fns';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  MessageCircle,
  QrCode,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createQrCode } from '@/app/actions/qr-codes';
import { saveRentPaymentDetails } from '@/app/actions/rent-payment-details';
import { useProperties } from '@/components/properties/property-provider';
import { useTenants } from '@/components/tenants/tenant-provider';
import { useTutorial } from '@/components/tutorial/tutorial-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useUser } from '@/firebase';
import { useRentPaymentDetails } from '@/hooks/use-rent-payment-details';
import { useToast } from '@/hooks/use-toast';
import {
  buildTenantPortalSignInUrl,
  buildTenantWelcomeMessage,
  ownerWelcomeStorageKey,
} from '@/lib/onboarding';
import { phoneKey } from '@/lib/phone';
import {
  PROPERTY_TYPE_OPTIONS,
  propertyVocabulary,
  sanitizeUnitCapacity,
  unitCountLabel,
} from '@/lib/property-vocabulary';
import {
  MOBILE_MONEY_NETWORKS,
  hasRentPaymentDetails,
  type RentPaymentDetails,
} from '@/lib/rent-payment-details';
import type { Property, PropertyType } from '@/lib/types';
import { defaultScheme, defaultUnitPrefix, generateUnitLabels, makeUnits, propertyUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import { whatsappLink } from '@/lib/whatsapp';

type WizardStep = 1 | 2 | 3;

export default function WelcomeOnboardingPage() {
  const router = useRouter();
  const { user } = useUser();
  const { properties, addProperty } = useProperties();
  const { addTenant } = useTenants();
  const { details: existingPaymentDetails } = useRentPaymentDetails();
  const { setPreferredPropertyType } = useTutorial();
  const { toast } = useToast();

  const [step, setStep] = useState<WizardStep>(1);

  // Step 1: First property state
  const [selectedType, setSelectedType] = useState<PropertyType>('Apartment Complex');
  const [propertyName, setPropertyName] = useState('');
  const [propertyLocation, setPropertyLocation] = useState('');
  const [unitCountInput, setUnitCountInput] = useState('4');
  const [bedSpacesInput, setBedSpacesInput] = useState('2');
  const [createdProperty, setCreatedProperty] = useState<Property | null>(null);
  const [savingProperty, setSavingProperty] = useState(false);

  // Step 2: Payment details state
  const [momoNetwork, setMomoNetwork] = useState<string>(MOBILE_MONEY_NETWORKS[0]);
  const [momoNumber, setMomoNumber] = useState('');
  const [momoName, setMomoName] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountName, setBankAccountName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [savingPayments, setSavingPayments] = useState(false);

  // Step 3: Occupant or QR state
  const [step3Mode, setStep3Mode] = useState<'tenant' | 'qr'>('tenant');
  const [tenantName, setTenantName] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [tenantEmail, setTenantEmail] = useState('');
  const [tenantRent, setTenantRent] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [savingTenant, setSavingTenant] = useState(false);
  const [addedTenantInfo, setAddedTenantInfo] = useState<{
    name: string;
    phone: string;
    unitLabel: string;
  } | null>(null);

  const [applyQrUrl, setApplyQrUrl] = useState<string | null>(null);
  const [issuingQr, setIssuingQr] = useState(false);

  const activeProperty = createdProperty ?? properties[0] ?? null;
  const vocab = useMemo(
    () => propertyVocabulary(activeProperty ?? selectedType),
    [activeProperty, selectedType]
  );

  // Pre-fill payment fields if already configured
  useEffect(() => {
    if (!hasRentPaymentDetails(existingPaymentDetails)) return;
    if (existingPaymentDetails.mobileMoneyNetwork) setMomoNetwork(existingPaymentDetails.mobileMoneyNetwork);
    if (existingPaymentDetails.mobileMoneyNumber) setMomoNumber(existingPaymentDetails.mobileMoneyNumber);
    if (existingPaymentDetails.mobileMoneyName) setMomoName(existingPaymentDetails.mobileMoneyName);
    if (existingPaymentDetails.bankName) setBankName(existingPaymentDetails.bankName);
    if (existingPaymentDetails.bankAccountName) setBankAccountName(existingPaymentDetails.bankAccountName);
    if (existingPaymentDetails.bankAccountNumber) setBankAccountNumber(existingPaymentDetails.bankAccountNumber);
  }, [existingPaymentDetails]);

  const availableUnits = useMemo(
    () => (activeProperty ? propertyUnits(activeProperty) ?? [] : []),
    [activeProperty]
  );

  useEffect(() => {
    if (availableUnits.length > 0 && !selectedUnitId) {
      setSelectedUnitId(availableUnits[0].id);
    }
  }, [availableUnits, selectedUnitId]);

  function finishSetup() {
    if (user) {
      try {
        localStorage.setItem(ownerWelcomeStorageKey(user.uid), new Date().toISOString());
      } catch {
        // Ignore storage errors
      }
    }
    router.push('/dashboard');
  }

  function handleSelectType(type: PropertyType) {
    setSelectedType(type);
    setPreferredPropertyType(type);
    if (type === 'House') {
      setUnitCountInput('1');
    } else if (unitCountInput === '1') {
      setUnitCountInput('4');
    }
  }

  function handleCreateProperty(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = propertyName.trim();
    const trimmedLocation = propertyLocation.trim();
    if (trimmedName.length < 2 || trimmedLocation.length < 2) {
      toast({
        variant: 'destructive',
        title: 'Enter property name and area',
        description: 'For example "Kabulonga Court" in "Kabulonga, Lusaka".',
      });
      return;
    }

    const count = Math.max(1, Math.min(500, Math.floor(Number(unitCountInput) || 1)));
    setSavingProperty(true);
    try {
      const labels = generateUnitLabels(defaultScheme(selectedType, count));
      const capacity = vocab.supportsBedSpaces ? sanitizeUnitCapacity(bedSpacesInput) : undefined;
      const unitList = makeUnits(labels).map((u) => (capacity ? { ...u, capacity } : u));

      const saved = addProperty({
        name: trimmedName,
        location: trimmedLocation,
        type: selectedType,
        units: unitList.length,
        unitList,
      });

      if (saved) {
        setCreatedProperty(saved);
        setPreferredPropertyType(selectedType);
        toast({
          title: 'Property added',
          description: `${saved.name} is ready with ${unitCountLabel(vocab, saved.units)}.`,
        });
        setStep(2);
      }
    } finally {
      setSavingProperty(false);
    }
  }

  async function handleSavePayments(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (!momoNumber.trim() && !bankAccountNumber.trim()) {
      setStep(3);
      return;
    }

    setSavingPayments(true);
    try {
      const payload: Partial<RentPaymentDetails> = {
        mobileMoneyNetwork: momoNumber.trim() ? momoNetwork : '',
        mobileMoneyNumber: momoNumber.trim(),
        mobileMoneyName: momoName.trim(),
        bankName: bankAccountNumber.trim() ? bankName.trim() : '',
        bankAccountName: bankAccountNumber.trim() ? bankAccountName.trim() : '',
        bankAccountNumber: bankAccountNumber.trim(),
      };
      const res = await saveRentPaymentDetails(await user.getIdToken(), payload);
      if (!res.ok) {
        toast({ variant: 'destructive', title: 'Could not save payment details', description: res.message });
        return;
      }
      toast({
        title: 'Payment details saved',
        description: 'Every invoice and tenant portal view will show how to pay you.',
      });
      setStep(3);
    } finally {
      setSavingPayments(false);
    }
  }

  async function handleAddFirstTenant(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProperty) {
      toast({ variant: 'destructive', title: 'Add a property in Step 1 first' });
      setStep(1);
      return;
    }

    const normalizedPhone = phoneKey(tenantPhone);
    const rent = Number(tenantRent);
    if (tenantName.trim().length < 2 || !normalizedPhone || !Number.isFinite(rent) || rent <= 0) {
      toast({
        variant: 'destructive',
        title: 'Check occupant details',
        description: 'Enter a full name, a valid mobile number (e.g. 0977 123 456), and monthly rent.',
      });
      return;
    }

    const chosenUnit =
      availableUnits.find((u) => u.id === selectedUnitId) ??
      availableUnits[0] ?? { id: undefined, label: `${vocab.unitSingular} 1` };

    const start = new Date();
    const end = addYears(start, 1);

    setSavingTenant(true);
    try {
      const id = await addTenant({
        name: tenantName.trim(),
        phone: normalizedPhone,
        email: tenantEmail.trim(),
        property: activeProperty.name,
        propertyId: activeProperty.id,
        unit: chosenUnit.label,
        unitId: chosenUnit.id,
        rentAmount: rent,
        leaseStartDate: format(start, 'yyyy-MM-dd'),
        leaseEndDate: format(end, 'yyyy-MM-dd'),
      });
      if (!id) throw new Error('Could not save tenant');

      setAddedTenantInfo({
        name: tenantName.trim(),
        phone: normalizedPhone,
        unitLabel: chosenUnit.label,
      });
      toast({
        title: `${vocab.occupantSingular} added`,
        description: `${tenantName.trim()} is now placed in ${chosenUnit.label}.`,
      });
    } catch {
      toast({
        variant: 'destructive',
        title: `Could not add ${vocab.occupantLower}`,
        description: 'Check your connection and try again.',
      });
    } finally {
      setSavingTenant(false);
    }
  }

  async function handleIssueApplyQr() {
    if (!user || !activeProperty) return;
    setIssuingQr(true);
    try {
      const res = await createQrCode(await user.getIdToken(), activeProperty.id, 'apply');
      if (!res.ok) {
        toast({ variant: 'destructive', title: 'Could not create Apply link', description: res.message });
        return;
      }
      const url = res.view.codes.apply?.url ?? null;
      setApplyQrUrl(url);
      if (url) {
        toast({ title: 'Apply link ready', description: 'Share this link or print the QR poster from Properties.' });
      }
    } finally {
      setIssuingQr(false);
    }
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://assetta.site';
  const welcomeMessage =
    addedTenantInfo && activeProperty
      ? buildTenantWelcomeMessage({
          tenantName: addedTenantInfo.name,
          propertyName: activeProperty.name,
          unitLabel: addedTenantInfo.unitLabel,
          unitSingular: vocab.unitSingular,
          baseOrigin: origin,
          phone: addedTenantInfo.phone,
        })
      : '';
  const welcomeWhatsappUrl = addedTenantInfo ? whatsappLink(addedTenantInfo.phone, welcomeMessage) : null;
  const welcomePortalUrl = addedTenantInfo ? buildTenantPortalSignInUrl(origin, addedTenantInfo.phone) : '';

  const STEPS: { num: WizardStep; title: string; icon: typeof Building2 }[] = [
    { num: 1, title: 'First property', icon: Building2 },
    { num: 2, title: 'How tenants pay', icon: CreditCard },
    { num: 3, title: `First ${vocab.occupantLower}`, icon: UserPlus },
  ];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 py-2">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#B8480A]">Owner Quick Setup</p>
          <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-foreground">
            Get your portfolio live in 2 minutes
          </h1>
        </div>
        <Button variant="ghost" size="sm" onClick={finishSetup}>
          Skip to Dashboard
          <ArrowRight className="ml-1.5 h-4 w-4" />
        </Button>
      </div>

      {/* Stepper bar */}
      <div className="grid grid-cols-3 gap-2">
        {STEPS.map((item) => {
          const done = step > item.num || (item.num === 1 && Boolean(activeProperty) && step !== 1);
          const active = step === item.num;
          const Icon = item.icon;
          return (
            <button
              key={item.num}
              type="button"
              onClick={() => setStep(item.num)}
              className={cn(
                'flex items-center gap-2.5 rounded-lg border p-3 text-left transition-colors',
                active
                  ? 'border-brand-navy bg-brand-navy text-white'
                  : done
                    ? 'border-emerald-600/30 bg-emerald-500/5 text-foreground'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
              )}
            >
              <span
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                  active
                    ? 'bg-[#F97420] text-white'
                    : done
                      ? 'bg-emerald-600 text-white'
                      : 'bg-muted text-muted-foreground'
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : item.num}
              </span>
              <span className="truncate text-xs font-semibold sm:text-sm">
                <Icon className="mr-1.5 hidden h-3.5 w-3.5 sm:inline" />
                {item.title}
              </span>
            </button>
          );
        })}
      </div>

      {/* STEP 1 */}
      {step === 1 && (
        <Card className="border-border shadow-none">
          <CardHeader>
            <CardTitle>1. Add your first property</CardTitle>
            <CardDescription>
              Choose the property type first — Mwine adapts room, unit, and occupant terms automatically.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {properties.length > 0 && !createdProperty && (
              <div className="flex flex-col justify-between gap-3 rounded-lg border border-emerald-600/30 bg-emerald-500/5 p-3.5 sm:flex-row sm:items-center">
                <div className="flex items-center gap-2.5 text-sm">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                  <span>
                    <strong>{properties[0].name}</strong> is already set up ({properties[0].units} spaces).
                  </span>
                </div>
                <Button variant="outline" size="sm" onClick={() => setStep(2)}>
                  Continue with {properties[0].name}
                </Button>
              </div>
            )}

            <form onSubmit={handleCreateProperty} className="space-y-5">
              <div className="space-y-2">
                <Label>What type of property is it?</Label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {PROPERTY_TYPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleSelectType(opt.value)}
                      className={cn(
                        'rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition-colors',
                        selectedType === opt.value
                          ? 'border-brand-navy bg-brand-navy text-white'
                          : 'border-border bg-background text-foreground hover:border-primary/50'
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="welcome-prop-name">Property name</Label>
                  <Input
                    id="welcome-prop-name"
                    placeholder={
                      selectedType === 'Boarding House'
                        ? 'e.g. UNZA View Boarding House'
                        : 'e.g. Kabulonga Gardens'
                    }
                    value={propertyName}
                    onChange={(e) => setPropertyName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="welcome-prop-loc">Area / Location</Label>
                  <Input
                    id="welcome-prop-loc"
                    placeholder="e.g. Kabulonga, Lusaka"
                    value={propertyLocation}
                    onChange={(e) => setPropertyLocation(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="welcome-unit-count">How many {vocab.unitPluralLower}?</Label>
                  <Input
                    id="welcome-unit-count"
                    type="number"
                    min={1}
                    max={500}
                    value={unitCountInput}
                    onChange={(e) => setUnitCountInput(e.target.value)}
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    We will automatically label them ({defaultUnitPrefix(selectedType)} 1,{' '}
                    {defaultUnitPrefix(selectedType)} 2…). You can rename any {vocab.unitLower} later.
                  </p>
                </div>

                {vocab.supportsBedSpaces && (
                  <div className="space-y-1.5">
                    <Label htmlFor="welcome-bed-spaces">Bed spaces per room (optional)</Label>
                    <Input
                      id="welcome-bed-spaces"
                      type="number"
                      min={1}
                      max={20}
                      value={bedSpacesInput}
                      onChange={(e) => setBedSpacesInput(e.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      Tracks shared rooms cleanly; Mwine still counts each room as one unit.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <Button type="button" variant="ghost" onClick={() => setStep(2)}>
                  Skip step
                </Button>
                <Button type="submit" disabled={savingProperty}>
                  {savingProperty && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save property &amp; continue
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* STEP 2 */}
      {step === 2 && (
        <Card className="border-border shadow-none">
          <CardHeader>
            <CardTitle>2. How should {vocab.occupantPluralLower} pay you?</CardTitle>
            <CardDescription>
              Add Mobile Money or Bank details once. They appear on every invoice and inside the Tenant Portal.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSavePayments} className="space-y-5">
              <div className="space-y-3 rounded-lg border border-border p-4">
                <p className="text-sm font-semibold">Mobile Money (optional)</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>Network</Label>
                    <Select value={momoNetwork} onValueChange={setMomoNetwork}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MOBILE_MONEY_NETWORKS.map((net) => (
                          <SelectItem key={net} value={net}>
                            {net}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="welcome-momo-num">Mobile Money number</Label>
                    <Input
                      id="welcome-momo-num"
                      type="tel"
                      placeholder="0977 123 456"
                      value={momoNumber}
                      onChange={(e) => setMomoNumber(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="welcome-momo-name">Registered name</Label>
                    <Input
                      id="welcome-momo-name"
                      placeholder="Mutale Banda"
                      value={momoName}
                      onChange={(e) => setMomoName(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3 rounded-lg border border-border p-4">
                <p className="text-sm font-semibold">Bank Transfer (optional)</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="welcome-bank-name">Bank name</Label>
                    <Input
                      id="welcome-bank-name"
                      placeholder="Zanaco / Stanbic / FNB"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="welcome-bank-acc">Account number</Label>
                    <Input
                      id="welcome-bank-acc"
                      placeholder="Account number"
                      value={bankAccountNumber}
                      onChange={(e) => setBankAccountNumber(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="welcome-bank-holder">Account name</Label>
                    <Input
                      id="welcome-bank-holder"
                      placeholder="PropBot Estates Ltd"
                      value={bankAccountName}
                      onChange={(e) => setBankAccountName(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <Button type="button" variant="ghost" onClick={() => setStep(3)}>
                  Skip for now
                </Button>
                <Button type="submit" disabled={savingPayments}>
                  {savingPayments && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save &amp; continue
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* STEP 3 */}
      {step === 3 && (
        <Card className="border-border shadow-none">
          <CardHeader>
            <CardTitle>3. Onboard your first {vocab.occupantLower}</CardTitle>
            <CardDescription>
              Add one {vocab.occupantLower} directly to unlock live rent figures — or generate an Apply link to share on
              WhatsApp so applicants fill in their own details.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-muted/30 p-1">
              <button
                type="button"
                onClick={() => setStep3Mode('tenant')}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-bold transition-colors sm:text-sm',
                  step3Mode === 'tenant'
                    ? 'bg-brand-navy text-white'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <UserPlus className="h-4 w-4" />
                Add a {vocab.occupantLower} now
              </button>
              <button
                type="button"
                onClick={() => setStep3Mode('qr')}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-bold transition-colors sm:text-sm',
                  step3Mode === 'qr'
                    ? 'bg-brand-navy text-white'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <QrCode className="h-4 w-4" />
                Share Apply QR Link
              </button>
            </div>

            {step3Mode === 'tenant' ? (
              addedTenantInfo ? (
                <div className="space-y-4 rounded-lg border border-emerald-600/30 bg-emerald-500/5 p-5">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
                    <div>
                      <h3 className="text-base font-bold text-foreground">
                        {addedTenantInfo.name} is live in {addedTenantInfo.unitLabel}!
                      </h3>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Invite them to the Tenant Portal so they can view their rent status, payment details, receipts,
                        and request repairs with their phone number.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {welcomeWhatsappUrl && (
                      <Button asChild variant="outline">
                        <a href={welcomeWhatsappUrl} target="_blank" rel="noopener noreferrer">
                          <MessageCircle className="mr-2 h-4 w-4" />
                          Send Welcome on WhatsApp
                        </a>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        void navigator.clipboard.writeText(welcomePortalUrl);
                        toast({ title: 'Portal sign-in link copied' });
                      }}
                    >
                      <Copy className="mr-2 h-4 w-4" />
                      Copy Sign-In Link
                    </Button>
                    <Button type="button" onClick={finishSetup} className="ml-auto">
                      <Sparkles className="mr-2 h-4 w-4" />
                      Open My Dashboard
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleAddFirstTenant} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="welcome-tenant-name">Full name</Label>
                      <Input
                        id="welcome-tenant-name"
                        placeholder="Chanda Mwila"
                        value={tenantName}
                        onChange={(e) => setTenantName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="welcome-tenant-phone">Mobile phone (for SMS reminders &amp; portal)</Label>
                      <Input
                        id="welcome-tenant-phone"
                        type="tel"
                        placeholder="0977 123 456"
                        value={tenantPhone}
                        onChange={(e) => setTenantPhone(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    {availableUnits.length > 0 && (
                      <div className="space-y-1.5">
                        <Label>{vocab.unitSingular}</Label>
                        <Select value={selectedUnitId} onValueChange={setSelectedUnitId}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {availableUnits.map((u) => (
                              <SelectItem key={u.id} value={u.id}>
                                {u.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label htmlFor="welcome-tenant-rent">Monthly {vocab.chargeLabel.toLowerCase()} (ZMW)</Label>
                      <Input
                        id="welcome-tenant-rent"
                        type="number"
                        min={1}
                        placeholder="3500"
                        value={tenantRent}
                        onChange={(e) => setTenantRent(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="welcome-tenant-email">Email (optional)</Label>
                      <Input
                        id="welcome-tenant-email"
                        type="email"
                        placeholder="tenant@example.com"
                        value={tenantEmail}
                        onChange={(e) => setTenantEmail(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <Button type="button" variant="ghost" onClick={finishSetup}>
                      Finish without adding yet
                    </Button>
                    <Button type="submit" disabled={savingTenant}>
                      {savingTenant && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Add {vocab.occupantLower}
                    </Button>
                  </div>
                </form>
              )
            ) : (
              <div className="space-y-4 rounded-lg border border-border p-4">
                <p className="text-sm text-muted-foreground">
                  {activeProperty ? (
                    <>
                      Create a public <strong>Apply link &amp; QR code</strong> for{' '}
                      <strong className="text-foreground">{activeProperty.name}</strong>. Applicants submit their own
                      details and show up in your <strong>Requests</strong> inbox for one-tap approval.
                    </>
                  ) : (
                    'Add a property in Step 1 first to generate its Apply QR link.'
                  )}
                </p>

                {applyQrUrl ? (
                  <div className="space-y-3 rounded-lg border border-emerald-600/30 bg-emerald-500/5 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                      Live Application Link
                    </p>
                    <p className="break-all font-mono text-xs text-foreground">{applyQrUrl}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          void navigator.clipboard.writeText(applyQrUrl);
                          toast({ title: 'Application link copied' });
                        }}
                      >
                        <Copy className="mr-1.5 h-3.5 w-3.5" />
                        Copy Link
                      </Button>
                      <Button asChild variant="outline" size="sm">
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(`Apply for a ${vocab.unitLower} at ${activeProperty?.name ?? 'our property'} on Mwine: ${applyQrUrl}`)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MessageCircle className="mr-1.5 h-3.5 w-3.5" />
                          Share on WhatsApp
                        </a>
                      </Button>
                      <Button type="button" size="sm" onClick={finishSetup} className="ml-auto">
                        Open My Dashboard
                        <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Button type="button" variant="ghost" onClick={finishSetup}>
                      Open Dashboard instead
                    </Button>
                    <Button
                      type="button"
                      disabled={!activeProperty || issuingQr}
                      onClick={() => void handleIssueApplyQr()}
                    >
                      {issuingQr && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Generate Apply Link
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
