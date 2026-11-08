'use client';

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { countries } from '@/lib/countries';
import { QR_LIMITS } from '@/lib/qr/shared';
import { TurnstileWidget } from './turnstile';
import { PUBLIC_COPY } from './copy';

/**
 * The application form on an Apply QR page. Plain inputs keep it light on
 * cheap phones. If sending fails, everything typed stays, and a retry reuses
 * the same key so the application is never saved twice.
 */
type Props = {
  waitingList: boolean;
  controllerName: string;
  /** 'on' needs the bot check, 'off' is development only, 'unavailable' shows a notice instead of the form. */
  check: 'on' | 'off' | 'unavailable';
  siteKey: string | null;
};

type Fields = {
  name: string;
  country: string;
  phone: string;
  email: string;
  desiredUnit: string;
  moveInDate: string;
  occupants: string;
  message: string;
  consent: boolean;
  adult: boolean;
  hp: string;
};

const EMPTY: Fields = {
  name: '',
  country: 'ZM',
  phone: '',
  email: '',
  desiredUnit: '',
  moveInDate: '',
  occupants: '1',
  message: '',
  consent: false,
  adult: false,
  hp: '',
};

const copy = PUBLIC_COPY.applyForm;
const BOX =
  'block h-12 rounded-lg border border-input bg-background px-3 text-base text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-ring aria-[invalid=true]:border-destructive';
const INPUT = `${BOX} w-full`;

function randomKey(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function todayLocal(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-foreground">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function ApplyForm({ waitingList, controllerName, check, siteKey }: Props) {
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [formError, setFormError] = useState('');
  const [sending, setSending] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [resetSignal, setResetSignal] = useState(0);
  const [reference, setReference] = useState<string | null>(null);
  const idempotencyKey = useMemo(randomKey, []);
  const controller = controllerName || copy.fallbackController;

  if (check === 'unavailable') {
    return <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">{copy.unavailable}</p>;
  }

  if (reference) {
    return (
      <section className="rounded-2xl border bg-card p-6 shadow-sm" aria-live="polite">
        <CheckCircle2 className="h-10 w-10 text-green-600" aria-hidden />
        <h2 className="mt-3 text-xl font-bold text-brand-navy">{copy.success.title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {waitingList ? copy.success.waitingListBody(controller) : copy.success.body(controller)}
        </p>
        <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{copy.success.reference}</p>
        <p className="font-mono text-2xl font-bold tracking-wider text-brand-navy">{reference}</p>
        <p className="mt-4 rounded-lg bg-muted p-3 text-sm">{copy.success.tip}</p>
      </section>
    );
  }

  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => {
    setFields((current) => ({ ...current, [key]: value }));
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setFormError('');
    try {
      const token = window.location.pathname.split('/')[2] ?? '';
      const response = await fetch('/api/qr/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, occupants: Number(fields.occupants), token, idempotencyKey, turnstileToken }),
      });
      const result = await response.json().catch(() => ({ ok: false, error: 'failed' }));
      if (result.ok) {
        setReference(String(result.reference));
        return;
      }
      if (result.error === 'inactive') {
        // The code was turned off while the form was open: show the same page as any inactive code.
        window.location.reload();
        return;
      }
      if (result.error === 'invalid') setErrors(result.fields ?? {});
      setFormError(copy.errors[result.error as keyof typeof copy.errors] ?? copy.errors.failed);
    } catch {
      setFormError(copy.errors.failed);
    } finally {
      setSending(false);
      setResetSignal((value) => value + 1);
    }
  };

  const waitingForCheck = check === 'on' && !turnstileToken;
  const errorProps = (key: string) => (errors[key] ? { 'aria-invalid': true, 'aria-describedby': `${key}-error` } : {});

  return (
    <form onSubmit={submit} noValidate className="space-y-5 rounded-2xl border bg-card p-5 shadow-sm">
      <Field id="name" label={copy.name} error={errors.name}>
        <input id="name" className={INPUT} autoComplete="name" maxLength={QR_LIMITS.name} required value={fields.name}
          onChange={(e) => set('name', e.target.value)} {...errorProps('name')} />
      </Field>

      <Field id="phone" label={copy.phone} error={errors.phone} hint={copy.phoneHint}>
        <div className="flex gap-2">
          <select aria-label={copy.country} className={`${BOX} w-28 shrink-0 px-2`} value={fields.country}
            onChange={(e) => set('country', e.target.value)}>
            {countries.map((country) => (
              <option key={country.code} value={country.code}>
                {country.code} {country.dial_code}
              </option>
            ))}
          </select>
          <input id="phone" className={`${BOX} min-w-0 flex-1`} type="tel" inputMode="tel" autoComplete="tel-national" maxLength={QR_LIMITS.phone}
            required value={fields.phone} onChange={(e) => set('phone', e.target.value)} {...errorProps('phone')} />
        </div>
      </Field>

      <Field id="email" label={copy.email} error={errors.email}>
        <input id="email" className={INPUT} type="email" inputMode="email" autoComplete="email" maxLength={QR_LIMITS.email}
          value={fields.email} onChange={(e) => set('email', e.target.value)} {...errorProps('email')} />
      </Field>

      <Field id="desiredUnit" label={copy.desiredUnit} error={errors.desiredUnit}>
        <input id="desiredUnit" className={INPUT} maxLength={QR_LIMITS.desiredUnit} placeholder={copy.desiredUnitPlaceholder}
          value={fields.desiredUnit} onChange={(e) => set('desiredUnit', e.target.value)} {...errorProps('desiredUnit')} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field id="moveInDate" label={copy.moveInDate} error={errors.moveInDate}>
          <input id="moveInDate" className={INPUT} type="date" min={todayLocal()} required value={fields.moveInDate}
            onChange={(e) => set('moveInDate', e.target.value)} {...errorProps('moveInDate')} />
        </Field>
        <Field id="occupants" label={copy.occupants} error={errors.occupants}>
          <input id="occupants" className={INPUT} type="number" inputMode="numeric" min={1} max={QR_LIMITS.maxOccupants} required
            value={fields.occupants} onChange={(e) => set('occupants', e.target.value)} {...errorProps('occupants')} />
        </Field>
      </div>

      <Field id="message" label={copy.message} error={errors.message}>
        <textarea id="message" rows={3} maxLength={QR_LIMITS.message} value={fields.message}
          className={`${INPUT} h-auto py-2`} onChange={(e) => set('message', e.target.value)} {...errorProps('message')} />
      </Field>

      {/* Hidden from people; bots that fill every field give themselves away. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="hp_field">Leave this empty</label>
        <input id="hp_field" name="hp_field" tabIndex={-1} autoComplete="off" value={fields.hp} onChange={(e) => set('hp', e.target.value)} />
      </div>

      <div className="space-y-3">
        {(['consent', 'adult'] as const).map((key) => (
          <div key={key}>
            <label className="flex items-start gap-3 text-sm leading-relaxed">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[hsl(var(--primary))]" checked={fields[key]}
                onChange={(e) => set(key, e.target.checked)} {...errorProps(key)} />
              <span>{key === 'consent' ? copy.consent(controller) : copy.adult}</span>
            </label>
            {errors[key] && (
              <p id={`${key}-error`} className="mt-1 pl-8 text-sm text-destructive">
                {errors[key]}
              </p>
            )}
          </div>
        ))}
        <a href="/privacy" target="_blank" rel="noopener" className="inline-block pl-8 text-sm font-medium text-primary underline underline-offset-2">
          {copy.privacyLink}
        </a>
      </div>

      {check === 'on' && siteKey && (
        <TurnstileWidget siteKey={siteKey} action="apply" onToken={setTurnstileToken} resetSignal={resetSignal} />
      )}

      {formError && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {formError}
        </p>
      )}

      <button type="submit" disabled={sending || waitingForCheck}
        className="flex h-12 w-full items-center justify-center rounded-lg bg-primary px-4 text-base font-semibold text-primary-foreground shadow-sm transition-opacity disabled:opacity-60">
        {sending && <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden />}
        {sending ? copy.sending : waitingForCheck ? copy.botCheck : waitingList ? copy.submitWaitingList : copy.submit}
      </button>
    </form>
  );
}
