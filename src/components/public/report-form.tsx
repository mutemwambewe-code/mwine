'use client';

import { useState, type FormEvent } from 'react';
import { Check, CheckCircle2, Copy, ExternalLink } from 'lucide-react';
import { cn } from '@/lib/utils';
import { QR_LIMITS, TICKET_KINDS, TICKET_URGENCIES, UNIT_ELSEWHERE, categoriesFor } from '@/lib/qr/shared';
import type { PublicProperty } from '@/lib/qr/public-view';
import { propertyVocabulary } from '@/lib/property-vocabulary';
import type { PropertyUnit, TicketKind, TicketUrgency } from '@/lib/types';
import { TurnstileWidget } from './turnstile';
import { PUBLIC_COPY } from './copy';
import {
  ConsentChecks, Field, FieldError, FormAlert, Honeypot, INPUT, PhoneField, SubmitButton, SuccessHeading, UnavailableNotice, errorProps,
  randomKey, tokenFromPath, useDraft, useFocusFirstInvalid, type FieldErrors,
} from './form-parts';

/**
 * The form on a Report QR page: maintenance or complaint first, then the
 * details. If sending fails, everything typed stays, and a retry reuses the
 * same key so the report is never saved twice. A copy of the answers is kept
 * in this tab until it is sent, so a reload loses nothing.
 */
type Props = {
  units: PropertyUnit[] | null;
  property?: PublicProperty;
  controllerName: string;
  check: 'on' | 'off' | 'unavailable';
  siteKey: string | null;
};

type Fields = {
  kind: TicketKind | '';
  category: string;
  urgency: TicketUrgency | '';
  unitId: string;
  unit: string;
  description: string;
  name: string;
  country: string;
  phone: string;
  consent: boolean;
  adult: boolean;
  hp: string;
};

const EMPTY: Fields = {
  kind: '',
  category: '',
  urgency: '',
  unitId: '',
  unit: '',
  description: '',
  name: '',
  country: 'ZM',
  phone: '',
  consent: false,
  adult: false,
  hp: '',
};

const copy = PUBLIC_COPY.reportForm;
/** Kept in the tab's draft. Never the ticks or the hidden bot field. */
const DRAFT_FIELDS = ['kind', 'category', 'urgency', 'unitId', 'unit', 'description', 'name', 'country', 'phone'] as const;
const CHOICE =
  'flex cursor-pointer items-start gap-3 rounded-xl border-2 p-4 transition-colors has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring';

export function ReportForm({ units, property, controllerName, check, siteKey }: Props) {
  const vocab = propertyVocabulary(property ? { type: property.type as any, customVocabulary: property.customVocabulary } : undefined);
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [sending, setSending] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [resetSignal, setResetSignal] = useState(0);
  const [idempotencyKey, setIdempotencyKey] = useState(randomKey);
  const [sent, setSent] = useState<{ reference: string; trackingUrl: string } | null>(null);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();
  const clearDraft = useDraft('report', fields, DRAFT_FIELDS, idempotencyKey, (saved, key) => {
    // Only choices this page offers come back; anything else starts empty.
    const kind = TICKET_KINDS.find((option) => option.value === saved.kind)?.value ?? '';
    const urgency = TICKET_URGENCIES.find((option) => option.value === saved.urgency)?.value ?? '';
    const category = kind && saved.category && categoriesFor(kind).includes(saved.category) ? saved.category : '';
    const unitId = saved.unitId && (saved.unitId === UNIT_ELSEWHERE || units?.some((unit) => unit.id === saved.unitId)) ? saved.unitId : '';
    setFields((current) => ({ ...current, ...saved, kind, urgency, category, unitId }));
    if (key) setIdempotencyKey(key);
  });
  const controller = controllerName || copy.fallbackController;

  if (check === 'unavailable') return <UnavailableNotice message={copy.unavailable} />;

  if (sent) {
    return (
      <ReportSent
        {...sent}
        controller={controller}
        onAnother={() => {
          // A new report gets a new retry key; who is reporting stays filled in.
          setFields((current) => ({ ...EMPTY, name: current.name, country: current.country, phone: current.phone }));
          setIdempotencyKey(randomKey());
          setSent(null);
        }}
      />
    );
  }

  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => {
    setFields((current) => ({ ...current, [key]: value, ...(key === 'kind' ? { category: '' } : {}) }));
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setFormError('');
    try {
      const response = await fetch('/api/qr/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, token: tokenFromPath(), idempotencyKey, turnstileToken }),
      });
      const result = await response.json().catch(() => ({ ok: false, error: 'failed' }));
      if (result.ok && typeof result.trackingPath === 'string' && result.trackingPath.startsWith('/track/')) {
        clearDraft();
        setSent({ reference: String(result.reference), trackingUrl: `${window.location.origin}${result.trackingPath}` });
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
  const descriptionLeft = QR_LIMITS.description - fields.description.length;

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-6 rounded-2xl border bg-card p-5 shadow-sm">
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold">{copy.kind}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {TICKET_KINDS.map((kind) => (
            <label key={kind.value} className={CHOICE}>
              <input type="radio" name="kind" value={kind.value} className="mt-1 h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
                checked={fields.kind === kind.value} onChange={() => set('kind', kind.value)} {...errorProps(errors, 'kind')} />
              <span>
                <span className="block font-semibold">{kind.label}</span>
                <span className="block text-sm text-muted-foreground">{kind.hint}</span>
              </span>
            </label>
          ))}
        </div>
        {errors.kind && <FieldError id="kind" message={errors.kind} />}
      </fieldset>

      {fields.kind && (
        <>
          <Field id="category" label={copy.category} error={errors.category}>
            <select id="category" className={INPUT} required value={fields.category} onChange={(e) => set('category', e.target.value)}
              {...errorProps(errors, 'category')}>
              <option value="" disabled>
                {copy.categoryPlaceholder}
              </option>
              {categoriesFor(fields.kind).map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </Field>

          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">{copy.urgency}</legend>
            {TICKET_URGENCIES.map((urgency) => (
              <label key={urgency.value} className={cn(CHOICE, 'p-3')}>
                <input type="radio" name="urgency" value={urgency.value} className="mt-1 h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
                  checked={fields.urgency === urgency.value} onChange={() => set('urgency', urgency.value)} {...errorProps(errors, 'urgency')} />
                <span>
                  <span className="block font-semibold">{urgency.label}</span>
                  <span className="block text-sm text-muted-foreground">{urgency.hint}</span>
                </span>
              </label>
            ))}
            {errors.urgency && <FieldError id="urgency" message={errors.urgency} />}
          </fieldset>

          {units ? (
            <Field id="unitId" label={`Which ${vocab.unitLower} is this about?`} error={errors.unitId}>
              <select id="unitId" className={INPUT} required value={fields.unitId} onChange={(e) => set('unitId', e.target.value)}
                {...errorProps(errors, 'unitId')}>
                <option value="" disabled>
                  Select your {vocab.unitLower}
                </option>
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.label}
                  </option>
                ))}
                <option value={UNIT_ELSEWHERE}>{copy.unitElsewhere}</option>
              </select>
            </Field>
          ) : (
            <Field id="unit" label={`Your ${vocab.unitLower} (if this is inside one)`} error={errors.unit}>
              <input id="unit" className={INPUT} maxLength={QR_LIMITS.unit} placeholder={`e.g. ${vocab.defaultPrefix} 4, or leave blank`} value={fields.unit}
                onChange={(e) => set('unit', e.target.value)} {...errorProps(errors, 'unit')} />
            </Field>
          )}

          <Field id="description" label={copy.description} error={errors.description}
            hint={descriptionLeft < 200 ? copy.charactersLeft(descriptionLeft) : copy.descriptionHint}>
            <textarea id="description" rows={4} required maxLength={QR_LIMITS.description} value={fields.description}
              className={`${INPUT} h-auto py-2`} onChange={(e) => set('description', e.target.value)} {...errorProps(errors, 'description')} />
          </Field>
        </>
      )}

      <Field id="name" label={copy.name} error={errors.name}>
        <input id="name" className={INPUT} autoComplete="name" maxLength={QR_LIMITS.name} required value={fields.name}
          onChange={(e) => set('name', e.target.value)} {...errorProps(errors, 'name')} />
      </Field>

      <PhoneField label={copy.phone} countryLabel={copy.country} hint={copy.phoneHint} country={fields.country} phone={fields.phone}
        errors={errors} onCountry={(value) => set('country', value)} onPhone={(value) => set('phone', value)} />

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
        <TurnstileWidget siteKey={siteKey} action="report" onToken={setTurnstileToken} resetSignal={resetSignal} />
      )}

      <FormAlert message={formError} />

      <SubmitButton busy={sending} disabled={waitingForCheck}>
        {sending ? copy.sending : waitingForCheck ? copy.botCheck : copy.submit}
      </SubmitButton>
    </form>
  );
}

function ReportSent({ reference, trackingUrl, controller, onAnother }: { reference: string; trackingUrl: string; controller: string; onAnother: () => void }) {
  const [copied, setCopied] = useState(false);
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(trackingUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked; the link is on screen to open and bookmark.
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-6 shadow-sm" aria-live="polite">
      <CheckCircle2 className="h-10 w-10 text-green-600" aria-hidden />
      <div>
        <SuccessHeading>{copy.success.title}</SuccessHeading>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{copy.success.body(controller)}</p>
      </div>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{copy.success.reference}</p>
        <p className="font-mono text-2xl font-bold tracking-wider text-brand-navy">{reference}</p>
      </div>
      <div className="space-y-2">
        <a href={trackingUrl} target="_blank" rel="noopener noreferrer"
          className="flex h-12 w-full items-center justify-center rounded-lg bg-primary px-4 text-base font-semibold text-primary-foreground shadow-sm">
          <ExternalLink className="mr-2 h-5 w-5" aria-hidden />
          {copy.success.track}
        </a>
        <button type="button" onClick={() => void copyLink()}
          className="flex h-12 w-full items-center justify-center rounded-lg border border-input bg-background px-4 text-base font-semibold">
          {copied ? <Check className="mr-2 h-5 w-5" aria-hidden /> : <Copy className="mr-2 h-5 w-5" aria-hidden />}
          {copied ? copy.success.copied : copy.success.copy}
        </button>
        <p className="text-xs text-muted-foreground">{copy.success.trackHint}</p>
      </div>
      <button type="button" onClick={onAnother} className="text-sm font-medium text-primary underline underline-offset-2">
        {copy.success.another}
      </button>
    </section>
  );
}
