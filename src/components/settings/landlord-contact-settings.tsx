'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Contact, Loader2 } from 'lucide-react';
import { getLandlordContact, saveLandlordContact, type LandlordContactView } from '@/app/actions/landlord-contact';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { CONTACT_LIMITS, EMPTY_SAVED_CONTACT, landlordContactLines, type SavedLandlordContact } from '@/lib/landlord-contact';
import { displayPhone } from '@/lib/phone';

const FIELDS: { key: keyof SavedLandlordContact; label: string; placeholder: (d: LandlordContactView['defaults']) => string; type?: string; max: number }[] = [
  { key: 'businessName', label: 'Name tenants know you by', placeholder: (d) => d.name, max: CONTACT_LIMITS.businessName },
  { key: 'phone', label: 'Phone', placeholder: (d) => (d.phone ? displayPhone(d.phone) : '0971 234 567'), type: 'tel', max: 24 },
  { key: 'email', label: 'Email', placeholder: (d) => d.email || 'you@example.com', type: 'email', max: CONTACT_LIMITS.email },
  { key: 'address', label: 'Office or postal address (optional)', placeholder: () => 'Plot 12, Leopards Hill Road, Lusaka', max: CONTACT_LIMITS.address },
  { key: 'hours', label: 'When to call (optional)', placeholder: () => 'Mon to Fri, 8:00 to 17:00', max: CONTACT_LIMITS.hours },
];

/** The contact details on every tenant email, invoice and message PDF. */
export function LandlordContactSettings() {
  const { user } = useUser();
  const { toast } = useToast();
  const [view, setView] = useState<LandlordContactView | null>(null);
  const [form, setForm] = useState<SavedLandlordContact>(EMPTY_SAVED_CONTACT);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const result = await getLandlordContact(await user.getIdToken());
      if (!result.ok) throw new Error(result.message);
      setView(result.value);
      setForm(result.value.saved);
      setState('ready');
    } catch {
      setState('error');
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const changed = view ? FIELDS.some(({ key }) => form[key] !== view.saved[key]) : false;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user || saving || !changed) return;
    setSaving(true);
    setError(null);
    try {
      const result = await saveLandlordContact(await user.getIdToken(), form);
      if (!result.ok) {
        setError({ field: result.field, message: result.message });
        return;
      }
      setView(result.value);
      setForm(result.value.saved);
      toast({ title: 'Contact details saved', description: 'Tenants see them on every email and document from now on.' });
    } catch {
      setError({ message: 'Your details were not saved. Check your connection and try again.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="overflow-hidden border-border/50 shadow-xl shadow-primary/5 glass-card">
      <CardHeader className="border-b border-border/10 bg-muted/20">
        <div className="flex items-start gap-4">
          <div className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 sm:flex">
            <Contact className="h-5 w-5 text-primary" />
          </div>
          <div className="space-y-1.5">
            <CardTitle className="text-2xl font-bold">How tenants reach you</CardTitle>
            <CardDescription className="text-base">
              Shown at the foot of every email, invoice and message you send through Assetta. Leave a field blank to use your account details.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-6">
        {state === 'loading' && <Skeleton className="h-48 rounded-xl" />}
        {state === 'error' && (
          <div className="flex items-center gap-3 rounded-xl border border-dashed p-4 text-sm">
            <p className="flex-1 text-muted-foreground">We could not load your contact details.</p>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        )}
        {state === 'ready' && view && (
          <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[1fr_260px]">
            <div className="grid gap-4 sm:grid-cols-2">
              {FIELDS.map((field) => (
                <div key={field.key} className={field.key === 'address' ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5'}>
                  <Label htmlFor={`contact-${field.key}`}>{field.label}</Label>
                  <Input
                    id={`contact-${field.key}`}
                    type={field.type ?? 'text'}
                    maxLength={field.max}
                    placeholder={field.placeholder(view.defaults)}
                    value={form[field.key]}
                    aria-invalid={error?.field === field.key}
                    onChange={(e) => setForm((current) => ({ ...current, [field.key]: e.target.value }))}
                  />
                  {error?.field === field.key && <p className="text-sm text-destructive">{error.message}</p>}
                </div>
              ))}
              {error && !error.field && <p className="text-sm text-destructive sm:col-span-2">{error.message}</p>}
              <div className="sm:col-span-2">
                <Button type="submit" disabled={!changed || saving}>
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save contact details
                </Button>
              </div>
            </div>
            <aside className="rounded-xl border bg-muted/30 p-4 text-sm" aria-label="What tenants see">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Tenants see</p>
              <p className="mt-2 font-semibold">{view.preview.name}</p>
              {landlordContactLines(view.preview).map((line) => (
                <p key={line} className="break-words text-muted-foreground">
                  {line}
                </p>
              ))}
              {landlordContactLines(view.preview).length === 0 && <p className="text-muted-foreground">Only your name, until you add a phone or email.</p>}
            </aside>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
