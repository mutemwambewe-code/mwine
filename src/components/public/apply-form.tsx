'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { QR_LIMITS } from '@/lib/qr/shared';
import type { PublicProperty } from '@/lib/qr/public-view';
import { propertyVocabulary } from '@/lib/property-vocabulary';
import { TurnstileWidget } from './turnstile';
import { PUBLIC_COPY } from './copy';
import {
  ConsentChecks, Field, FormAlert, Honeypot, INPUT, PhoneField, SubmitButton, SuccessHeading, UnavailableNotice, errorProps, randomKey,
  tokenFromPath, useDraft, useFocusFirstInvalid, type FieldErrors,
} from './form-parts';

/**
 * The application form on an Apply QR page. Plain inputs keep it light on
 * cheap phones. If sending fails, everything typed stays, and a retry reuses
 * the same key so the application is never saved twice. A copy of the answers
 * is kept in this tab until it is sent, so a reload loses nothing.
 */
type Props = {
  waitingList: boolean;
  property?: PublicProperty;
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
  occupants: '',
  message: '',
  consent: false,
  adult: false,
  hp: '',
};

const copy = PUBLIC_COPY.applyForm;
/** Kept in the tab's draft. Never the ticks or the hidden bot field. */
const DRAFT_FIELDS = ['name', 'country', 'phone', 'email', 'desiredUnit', 'moveInDate', 'occupants', 'message'] as const;
function todayLocal(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function ApplyForm({ waitingList, property, controllerName, check, siteKey }: Props) {
  const vocab = propertyVocabulary(property ? { type: property.type as any, customVocabulary: property.customVocabulary } : undefined);
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [sending, setSending] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [resetSignal, setResetSignal] = useState(0);
  const [reference, setReference] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(randomKey);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();
  const clearDraft = useDraft('apply', fields, DRAFT_FIELDS, idempotencyKey, (saved, key) => {
    setFields((current) => ({ ...current, ...saved }));
    if (key) setIdempotencyKey(key);
  });
  const controller = controllerName || copy.fallbackController;

  if (check === 'unavailable') {
    return <UnavailableNotice message={copy.unavailable} />;
  }

  if (reference) {
    return (
      <section className="rounded-2xl border bg-card p-6 shadow-sm" aria-live="polite">
        <CheckCircle2 className="h-10 w-10 text-green-600" aria-hidden />
        <SuccessHeading className="mt-3">{copy.success.title}</SuccessHeading>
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
      const token = tokenFromPath();
      const response = await fetch('/api/qr/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, occupants: Number(fields.occupants), token, idempotencyKey, turnstileToken }),
      });
      const result = await response.json().catch(() => ({ ok: false, error: 'failed' }));
      if (result.ok) {
        clearDraft();
        setReference(String(result.reference));
        return;
      }
      if (result.error === 'inactive') {
        // The code was turned off while the form was open: show the same page as any inactive code.
        window.location.reload();
        return;
      }
      if (result.error === 'invalid') {
        setErrors(result.fields ?? {});
        focusFirstInvalid();
      }
      setFormError(copy.errors[result.error as keyof typeof copy.errors] ?? copy.errors.failed);
    } catch {
      setFormError(copy.errors.failed);
    } finally {
      setSending(false);
      setResetSignal((value) => value + 1);
    }
  };

  const waitingForCheck = check === 'on' && !turnstileToken;

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-5 rounded-2xl border bg-card p-5 shadow-sm">
      <Field id="name" label={copy.name} error={errors.name}>
        <input id="name" className={INPUT} autoComplete="name" maxLength={QR_LIMITS.name} required value={fields.name}
          onChange={(e) => set('name', e.target.value)} {...errorProps(errors, 'name')} />
      </Field>

      <PhoneField label={copy.phone} countryLabel={copy.country} hint={copy.phoneHint} country={fields.country} phone={fields.phone}
        errors={errors} onCountry={(value) => set('country', value)} onPhone={(value) => set('phone', value)} />

      <Field id="email" label={copy.email} error={errors.email}>
        <input id="email" className={INPUT} type="email" inputMode="email" autoComplete="email" maxLength={QR_LIMITS.email}
          value={fields.email} onChange={(e) => set('email', e.target.value)} {...errorProps(errors, 'email')} />
      </Field>

      <Field id="desiredUnit" label={`Which ${vocab.unitLower} are you looking for?`} error={errors.desiredUnit}>
        <input id="desiredUnit" className={INPUT} maxLength={QR_LIMITS.desiredUnit}
          placeholder={vocab.supportsBedSpaces ? 'e.g. 2-bed room, single room' : `e.g. ${vocab.defaultPrefix} 2, ground floor`}
          value={fields.desiredUnit} onChange={(e) => set('desiredUnit', e.target.value)} {...errorProps(errors, 'desiredUnit')} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field id="moveInDate" label={copy.moveInDate} error={errors.moveInDate}>
          <input id="moveInDate" className={INPUT} type="date" min={todayLocal()} required value={fields.moveInDate}
            onChange={(e) => set('moveInDate', e.target.value)} {...errorProps(errors, 'moveInDate')} />
        </Field>
        <Field id="occupants" label={copy.occupants} error={errors.occupants}>
          <input id="occupants" className={INPUT} type="number" inputMode="numeric" min={1} max={QR_LIMITS.maxOccupants} required
            value={fields.occupants} onChange={(e) => set('occupants', e.target.value)} {...errorProps(errors, 'occupants')} />
        </Field>
      </div>

      <Field id="message" label={copy.message} error={errors.message}>
        <textarea id="message" rows={3} maxLength={QR_LIMITS.message} value={fields.message}
          className={`${INPUT} h-auto py-2`} onChange={(e) => set('message', e.target.value)} {...errorProps(errors, 'message')} />
      </Field>

      <Honeypot value={fields.hp} onChange={(value) => set('hp', value)} />

      <ConsentChecks
        errors={errors}
        privacyLabel={copy.privacyLink}
        checks={[
          { key: 'consent', label: copy.consent(controller), checked: fields.consent, onChange: (value) => set('consent', value) },
          { key: 'adult', label: copy.adult, checked: fields.adult, onChange: (value) => set('adult', value) },
        ]}
      />

      {check === 'on' && siteKey && (
        <TurnstileWidget siteKey={siteKey} action="apply" onToken={setTurnstileToken} resetSignal={resetSignal} />
      )}

      <FormAlert message={formError} />

      <SubmitButton busy={sending} disabled={waitingForCheck}>
        {sending ? copy.sending : waitingForCheck ? copy.botCheck : waitingList ? copy.submitWaitingList : copy.submit}
      </SubmitButton>
    </form>
  );
}
