'use client';

import { useCallback, useEffect, useState } from 'react';
import { BellRing, Loader2, Mail, MessageSquare, Send } from 'lucide-react';
import { getRequestAlertSettings, sendRequestAlertTest, setRequestAlertPhone, setRequestAlertSettings } from '@/app/actions/request-alerts';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { displayPhone } from '@/lib/phone';
import { ALERT_QUIET_MINUTES, ALERT_SMS_PER_DAY } from '@/lib/requests/alert-plan';
import type { AlertSettingsView } from '@/lib/requests/alerts';

const TEST_MESSAGES = {
  sent: { title: 'Test sent', description: 'It should arrive within a minute.' },
  'no-address': { title: 'Nothing to send to', description: 'Add the missing detail first.' },
  'too-many': { title: 'Test not sent', description: 'You have sent the most tests for today. Try again tomorrow.' },
  failed: { title: 'Test not delivered', description: 'Check the number or address, then try again.' },
} as const;

/** Where alerts about new reports and applications go, and whether they go at all. */
export function RequestAlertSettings() {
  const { user } = useUser();
  const { toast } = useToast();
  const [view, setView] = useState<AlertSettingsView | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState<'sms' | 'email' | 'test-sms' | 'test-email' | 'phone' | null>(null);
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [phoneError, setPhoneError] = useState('');

  const savePhone = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || busy) return;
    setBusy('phone');
    setPhoneError('');
    try {
      const result = await setRequestAlertPhone(await user.getIdToken(), phoneDraft);
      if (!result.ok) {
        setPhoneError(result.message);
        return;
      }
      setView(result.value);
      setEditingPhone(false);
      toast({ title: 'Alert number saved', description: result.value.phone ? `Alert texts go to ${displayPhone(result.value.phone)}.` : undefined });
    } catch {
      setPhoneError('Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  };

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const result = await getRequestAlertSettings(await user.getIdToken());
      if (!result.ok) throw new Error(result.message);
      setView(result.value);
      setState('ready');
    } catch {
      setState('error');
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (channel: 'sms' | 'email', on: boolean) => {
    if (!user || !view || busy) return;
    setBusy(channel);
    const next = { sms: view.sms, email: view.email, [channel]: on };
    try {
      const result = await setRequestAlertSettings(await user.getIdToken(), next);
      if (!result.ok) throw new Error(result.message);
      setView(result.value);
    } catch {
      toast({ variant: 'destructive', title: 'Not saved', description: 'Check your connection and try again.' });
    } finally {
      setBusy(null);
    }
  };

  const test = async (channel: 'sms' | 'email') => {
    if (!user || busy) return;
    setBusy(channel === 'sms' ? 'test-sms' : 'test-email');
    try {
      const result = await sendRequestAlertTest(await user.getIdToken(), channel);
      if (!result.ok) throw new Error(result.message);
      const message = TEST_MESSAGES[result.value];
      toast({ ...message, variant: result.value === 'sent' ? 'default' : 'destructive' });
    } catch {
      toast({ variant: 'destructive', title: 'Test not sent', description: 'Check your connection and try again.' });
    } finally {
      setBusy(null);
    }
  };

  const rows = view
    ? [
        {
          channel: 'sms' as const,
          icon: MessageSquare,
          label: 'Text messages',
          on: view.sms,
          address: view.phone ? displayPhone(view.phone) : null,
          missing: <>Add the number alert texts should go to.</>,
        },
        {
          channel: 'email' as const,
          icon: Mail,
          label: 'Email',
          on: view.email,
          address: view.emailAddress,
          missing: <>Verify your email address to get alert emails.</>,
        },
      ]
    : [];

  return (
    <Card className="border-border/50 shadow-xl shadow-primary/5">
      <CardHeader className="pb-4">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-orange-500/10">
          <BellRing className="h-5 w-5 text-orange-500" />
        </div>
        <CardTitle className="text-xl">Request alerts</CardTitle>
        <CardDescription>
          Hear about new reports and applications from your QR codes. Emergencies come straight away. Other requests arriving within{' '}
          {ALERT_QUIET_MINUTES} minutes of an alert are grouped into your next one, or a morning summary. These alerts do not use your SMS or
          email allowance.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {state === 'loading' && <Skeleton className="h-32 rounded-xl" />}
        {state === 'error' && (
          <div className="flex items-center gap-3 rounded-xl border border-dashed p-4 text-sm">
            <p className="flex-1 text-muted-foreground">We could not load your alert settings.</p>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        )}
        {rows.map((row) => (
          <div key={row.channel} className="flex flex-col gap-3 rounded-xl border border-border/50 bg-muted/30 p-4 sm:flex-row sm:items-center">
            <row.icon className="hidden h-5 w-5 shrink-0 text-muted-foreground sm:block" />
            <div className="min-w-0 flex-1">
              <Label htmlFor={`alerts-${row.channel}`} className="cursor-pointer font-bold">
                {row.label}
              </Label>
              <p className="break-all text-sm text-muted-foreground">{row.address ?? row.missing}</p>
              {row.channel === 'sms' && !editingPhone && (
                <button
                  type="button"
                  className="mt-1 text-sm font-medium text-primary underline-offset-2 hover:underline"
                  onClick={() => {
                    setPhoneDraft(view?.phone ?? '');
                    setPhoneError('');
                    setEditingPhone(true);
                  }}
                >
                  {row.address ? 'Change number' : 'Add a number'}
                </button>
              )}
              {row.channel === 'sms' && editingPhone && (
                <form onSubmit={savePhone} noValidate className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-start">
                  <div className="flex-1 space-y-1">
                    <Input type="tel" inputMode="tel" maxLength={24} placeholder="0971 234 567" value={phoneDraft} aria-label="Alert phone number"
                      aria-invalid={Boolean(phoneError)} onChange={(e) => setPhoneDraft(e.target.value)} />
                    {phoneError && <p className="text-sm text-destructive">{phoneError}</p>}
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" className="h-10" disabled={busy !== null}>
                      {busy === 'phone' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Save
                    </Button>
                    <Button type="button" size="sm" variant="ghost" className="h-10" onClick={() => setEditingPhone(false)} disabled={busy !== null}>
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </div>
            <div className="flex items-center gap-3">
              {row.address && row.on && (
                <Button variant="outline" size="sm" onClick={() => void test(row.channel)} disabled={busy !== null}>
                  {busy === `test-${row.channel}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                  Send a test
                </Button>
              )}
              <Switch
                id={`alerts-${row.channel}`}
                checked={row.on}
                disabled={busy !== null}
                onCheckedChange={(checked) => void toggle(row.channel, checked)}
              />
            </div>
          </div>
        ))}
        {view && <p className="text-xs text-muted-foreground">Up to {ALERT_SMS_PER_DAY} alert texts a day. Everything also appears in Requests.</p>}
      </CardContent>
    </Card>
  );
}
