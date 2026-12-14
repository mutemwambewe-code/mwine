'use client';

import { useMemo, useState } from 'react';
import { format, parse } from 'date-fns';
import { collection, doc, setDoc, updateDoc } from 'firebase/firestore';
import { AlertTriangle, CheckCircle2, Download, ExternalLink, Loader2 } from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { useProperties } from '@/components/properties/property-provider';
import { useTenants } from '@/components/tenants/tenant-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useSubscription } from '@/hooks/use-subscription';
import { useToast } from '@/hooks/use-toast';
import { formatKwacha } from '@/lib/pricing';
import type { TaxReturn } from '@/lib/types';
import {
  TAX_ONLINE_URL,
  collectReceipts,
  monthlyTaxForYear,
  ratesForYear,
  ratesNeedReview,
  type MonthlyTax,
} from '@/lib/zra/rental-tax';

const FIRST_TAX_YEAR = 2022;

function statusFor(month: MonthlyTax, filed: TaxReturn | undefined, now: Date) {
  if (filed) return { label: 'Filed', variant: 'success' as const };
  if (month.grossRent === 0) return { label: 'No rent', variant: 'secondary' as const };
  if (now > month.dueDate) return { label: 'Overdue', variant: 'destructive' as const };
  return { label: 'To file', variant: 'outline' as const };
}

export function TaxCentre() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { tenants } = useTenants();
  const { properties } = useProperties();
  const { userProfile } = useSubscription();
  const { toast } = useToast();

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [tpin, setTpin] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [filing, setFiling] = useState<MonthlyTax | null>(null);
  const [reference, setReference] = useState('');
  const [isSavingReturn, setIsSavingReturn] = useState(false);

  const returnsCollection = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'users', user.uid, 'tax_returns') : null),
    [firestore, user]
  );
  const { data: returns } = useCollection<TaxReturn>(returnsCollection);

  const vatRegistered = userProfile?.vat_registered === true;
  const savedTpin = userProfile?.tax_tpin ?? '';

  const months = useMemo(
    () => monthlyTaxForYear(collectReceipts(tenants, properties), year, vatRegistered),
    [tenants, properties, year, vatRegistered]
  );

  const totals = useMemo(
    () => ({
      rent: months.reduce((total, month) => total + month.grossRent, 0),
      tax: months.reduce((total, month) => total + month.tax, 0),
      taxAtSingleRate: months.reduce((total, month) => total + month.taxAtSingleRate, 0),
    }),
    [months]
  );

  const filedPeriods = useMemo(() => new Map((returns ?? []).map((item) => [item.period, item])), [returns]);
  const nextToFile = months.find((month) => month.grossRent > 0 && !filedPeriods.has(month.period));
  const rates = ratesForYear(year);
  const years = Array.from({ length: now.getFullYear() - FIRST_TAX_YEAR + 1 }, (_, index) => now.getFullYear() - index);

  async function saveProfile(next: { tax_tpin?: string; vat_registered?: boolean }) {
    if (!firestore || !user) return;
    if (next.tax_tpin && !/^\d{10}$/.test(next.tax_tpin)) {
      toast({ variant: 'destructive', title: 'A TPIN has 10 digits' });
      return;
    }

    setIsSavingProfile(true);
    try {
      await updateDoc(doc(firestore, 'users', user.uid), next);
      toast({ title: 'Tax details saved' });
    } catch (error) {
      console.error('[TaxCentre] Could not save tax details:', error);
      toast({ variant: 'destructive', title: 'Could not save your tax details' });
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function recordFiling() {
    if (!returnsCollection || !filing) return;

    setIsSavingReturn(true);
    try {
      const record: TaxReturn = {
        id: filing.period,
        period: filing.period,
        grossRent: filing.grossRent,
        taxDue: filing.tax,
        vatDue: filing.vat,
        status: 'filed',
        filedDate: new Date().toISOString(),
        reference: reference.trim(),
      };
      await setDoc(doc(returnsCollection, filing.period), record);
      toast({ title: 'Return recorded' });
      setFiling(null);
      setReference('');
    } catch (error) {
      console.error('[TaxCentre] Could not record the return:', error);
      toast({ variant: 'destructive', title: 'Could not record this return' });
    } finally {
      setIsSavingReturn(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Next return</CardDescription>
            <CardTitle className="text-2xl">{nextToFile ? formatKwacha(nextToFile.tax) : 'All filed'}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {nextToFile ? `File and pay by ${format(nextToFile.dueDate, 'd MMMM yyyy')}` : `Nothing outstanding for ${year}`}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Rent received in {year}</CardDescription>
            <CardTitle className="text-2xl">{formatKwacha(totals.rent)}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">Taken from the payments you have logged</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Rental tax for {year}</CardDescription>
            <CardTitle className="text-2xl">{formatKwacha(totals.tax)}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            0% to {formatKwacha(rates.nilLimit)}, {rates.lowerRate}% to {formatKwacha(rates.upperLimit)}, {rates.upperRate}% above
          </CardContent>
        </Card>
      </div>

      {ratesNeedReview(year) && (
        <div className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>These figures use the {rates.fromYear} rates. Check that they still apply for {year} before you file.</p>
        </div>
      )}

      {totals.taxAtSingleRate !== totals.tax && (
        <div className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            ZRA&apos;s published guide charges one rate on all of a landlord&apos;s rent, which would make this year&apos;s tax{' '}
            {formatKwacha(totals.taxAtSingleRate)}. The figures here tax each band separately, as the Income Tax Act reads.
            Confirm the method with ZRA on 4111 or with your tax adviser before you file.
          </p>
        </div>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>Monthly Returns</CardTitle>
              <CardDescription>
                Rental tax is due by the 14th of the month after you receive rent. Download a pack, file on TaxOnline, then
                record your reference here.
              </CardDescription>
            </div>
            <div className="flex shrink-0 gap-2">
              <Select value={String(year)} onValueChange={(value) => setYear(Number(value))}>
                <SelectTrigger className="w-28" aria-label="Tax year">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {years.map((option) => (
                    <SelectItem key={option} value={String(option)}>{option}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button asChild variant="outline">
                <a href={TAX_ONLINE_URL} target="_blank" rel="noreferrer">
                  TaxOnline
                  <ExternalLink className="ml-2 h-4 w-4" />
                </a>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">Rent received</TableHead>
                <TableHead className="text-right">Rental tax</TableHead>
                {vatRegistered && <TableHead className="text-right">VAT</TableHead>}
                <TableHead>Due</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {months.map((month) => {
                const filed = filedPeriods.get(month.period);
                const status = statusFor(month, filed, now);
                return (
                  <TableRow key={month.period}>
                    <TableCell className="font-medium">{format(parse(month.period, 'yyyy-MM', new Date()), 'MMMM')}</TableCell>
                    <TableCell className="text-right">{formatKwacha(month.grossRent)}</TableCell>
                    <TableCell className="text-right">{formatKwacha(month.tax)}</TableCell>
                    {vatRegistered && <TableCell className="text-right">{formatKwacha(month.vat)}</TableCell>}
                    <TableCell>{format(month.dueDate, 'd MMM yyyy')}</TableCell>
                    <TableCell>
                      <Badge variant={status.variant}>{status.label}</Badge>
                      {filed?.reference && <p className="mt-1 text-xs text-muted-foreground">{filed.reference}</p>}
                    </TableCell>
                    <TableCell className="text-right">
                      {month.grossRent > 0 && (
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              const { downloadReturnPack } = await import('@/lib/zra/return-pack');
                              downloadReturnPack(month, { name: userProfile?.name ?? '', tpin: savedTpin });
                            }}
                          >
                            <Download className="mr-1 h-4 w-4" />
                            Pack
                          </Button>
                          {!filed && (
                            <Button variant="ghost" size="sm" onClick={() => setFiling(month)}>
                              <CheckCircle2 className="mr-1 h-4 w-4" />
                              Mark filed
                            </Button>
                          )}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your Tax Details</CardTitle>
          <CardDescription>These appear on your return packs and decide how VAT is treated.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex max-w-md items-end gap-2">
            <div className="flex-1 space-y-2">
              <Label htmlFor="tax-tpin">TPIN</Label>
              <Input
                id="tax-tpin"
                inputMode="numeric"
                maxLength={10}
                value={tpin ?? savedTpin}
                onChange={(event) => setTpin(event.target.value.replace(/\D/g, ''))}
              />
            </div>
            <Button
              variant="outline"
              disabled={isSavingProfile || tpin === null || tpin === savedTpin}
              onClick={() => saveProfile({ tax_tpin: tpin ?? '' })}
            >
              Save
            </Button>
          </div>
          <div className="flex items-start gap-2">
            <Checkbox
              id="vat-registered"
              checked={vatRegistered}
              disabled={isSavingProfile}
              onCheckedChange={(checked) => saveProfile({ vat_registered: checked === true })}
            />
            <Label htmlFor="vat-registered" className="font-normal leading-snug">
              I am registered for VAT. Commercial rent then shows 16% VAT. Shopping Complex properties count as commercial,
              and all other property types count as residential.
            </Label>
          </div>
        </CardContent>
      </Card>

      <Dialog open={filing !== null} onOpenChange={(open) => !open && setFiling(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record your filed return</DialogTitle>
            <DialogDescription>
              Mwine cannot submit to ZRA for you. Record this after you have filed on TaxOnline.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="filing-reference">Acknowledgement or payment reference</Label>
            <Input id="filing-reference" maxLength={60} value={reference} onChange={(event) => setReference(event.target.value)} />
          </div>
          <DialogFooter>
            <Button disabled={isSavingReturn || !reference.trim()} onClick={recordFiling}>
              {isSavingReturn && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
