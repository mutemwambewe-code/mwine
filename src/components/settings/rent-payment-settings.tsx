'use client';

import { useEffect, useState } from 'react';
import { Banknote, Building2, Loader2, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useRentPaymentDetails } from '@/hooks/use-rent-payment-details';
import {
  EMPTY_RENT_PAYMENT_DETAILS,
  MOBILE_MONEY_NETWORKS,
  RENT_PAYMENT_LIMITS,
  hasBank,
  hasMobileMoney,
  type RentPaymentDetails,
} from '@/lib/rent-payment-details';

type Field = keyof RentPaymentDetails;

/**
 * Where landlords set how tenants pay rent. These details appear on every
 * invoice until tenants can pay inside Assetta.
 */
export function RentPaymentSettings() {
  const { details, isLoading, save } = useRentPaymentDetails();
  const { toast } = useToast();
  const [form, setForm] = useState<RentPaymentDetails>(EMPTY_RENT_PAYMENT_DETAILS);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setForm(details);
  }, [details]);

  const set = (field: Field) => (value: string) => setForm((current) => ({ ...current, [field]: value }));
  const input = (field: Field, label: string, placeholder: string, inputMode?: 'tel' | 'numeric' | 'text') => (
    <div className="space-y-2">
      <Label htmlFor={field}>{label}</Label>
      <Input
        id={field}
        value={form[field]}
        placeholder={placeholder}
        inputMode={inputMode}
        maxLength={RENT_PAYMENT_LIMITS[field]}
        onChange={(event) => set(field)(event.target.value)}
        className="h-11 rounded-xl"
      />
    </div>
  );

  const momoIncomplete = Boolean(form.mobileMoneyNetwork || form.mobileMoneyName) && !form.mobileMoneyNumber.trim();
  const bankIncomplete = Boolean(form.bankName || form.bankAccountName || form.bankBranch) && !form.bankAccountNumber.trim();

  async function handleSave() {
    if (momoIncomplete || bankIncomplete) {
      toast({
        variant: 'destructive',
        title: 'Add the account number',
        description: momoIncomplete ? 'Enter the mobile money number tenants should pay to.' : 'Enter the bank account number tenants should pay to.',
      });
      return;
    }
    setIsSaving(true);
    try {
      const result = await save(form);
      toast({
        title: 'Payment details saved',
        description: result.notified
          ? 'They now appear on every invoice. We have emailed you a record of the change.'
          : 'They now appear on every invoice you send.',
      });
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Could not save', description: error?.message || 'Please try again.' });
    } finally {
      setIsSaving(false);
    }
  }

  if (isLoading) {
    return <Skeleton className="h-[520px] w-full rounded-2xl" />;
  }

  const configured = hasMobileMoney(details) || hasBank(details);

  return (
    <Card className="overflow-hidden border-border/50 shadow-xl shadow-primary/5 glass-card">
      <CardHeader className="border-b border-border/10 bg-muted/20">
        <div className="flex items-start gap-4">
          <div className="hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-500/10">
            <Banknote className="h-5 w-5 text-orange-500" />
          </div>
          <div className="space-y-1.5">
            <CardTitle className="text-2xl font-bold">How tenants pay you</CardTitle>
            <CardDescription className="text-base">
              Shown on every invoice, with the invoice number as the payment reference. Rent goes straight to you: Assetta never holds it.
            </CardDescription>
            {!configured && (
              <p className="text-sm font-medium text-amber-600 dark:text-amber-400">
                No payment details yet. Invoices ask tenants to contact you until you add them.
              </p>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-8 pt-8">
        <section className="space-y-4">
          <div className="flex items-center gap-2 font-semibold">
            <Smartphone className="h-4 w-4 text-muted-foreground" /> Mobile money
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="mobileMoneyNetwork">Network</Label>
              <Select value={form.mobileMoneyNetwork || undefined} onValueChange={set('mobileMoneyNetwork')}>
                <SelectTrigger id="mobileMoneyNetwork" className="h-11 rounded-xl">
                  <SelectValue placeholder="Choose a network" />
                </SelectTrigger>
                <SelectContent>
                  {MOBILE_MONEY_NETWORKS.map((network) => (
                    <SelectItem key={network} value={network}>
                      {network}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {input('mobileMoneyNumber', 'Number', 'e.g. 0971 234 567', 'tel')}
            {input('mobileMoneyName', 'Registered name', 'Name on the account')}
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-center gap-2 font-semibold">
            <Building2 className="h-4 w-4 text-muted-foreground" /> Bank transfer
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {input('bankName', 'Bank', 'e.g. Zanaco')}
            {input('bankAccountName', 'Account name', 'Name on the account')}
            {input('bankAccountNumber', 'Account number', 'Account number', 'numeric')}
            {input('bankBranch', 'Branch', 'e.g. Cairo Road')}
            {input('bankSwift', 'SWIFT code (optional)', 'For payments from abroad')}
          </div>
        </section>

        <section className="space-y-2">
          <Label htmlFor="instructions">Other instructions (optional)</Label>
          <Textarea
            id="instructions"
            value={form.instructions}
            maxLength={RENT_PAYMENT_LIMITS.instructions}
            onChange={(event) => set('instructions')(event.target.value)}
            placeholder="For example: cash payments are accepted at the site office on weekdays, 08:00 to 17:00."
            rows={3}
            className="rounded-xl"
          />
          <p className="text-xs text-muted-foreground">
            {form.instructions.length}/{RENT_PAYMENT_LIMITS.instructions}
          </p>
        </section>

        <div className="flex flex-col-reverse gap-3 border-t border-border/40 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground max-w-md">
            Invoices show exactly what you save here, so check carefully. For your security, we email you whenever these details change.
          </p>
          <Button onClick={handleSave} disabled={isSaving} className="rounded-xl px-8 font-semibold">
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save payment details
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
