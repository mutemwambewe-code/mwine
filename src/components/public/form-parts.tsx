'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { countries } from '@/lib/countries';
import { QR_LIMITS } from '@/lib/qr/shared';

/**
 * Pieces shared by the public QR forms. Plain inputs rather than the app's
 * component library keep the pages light on cheap phones.
 */
export const BOX =
  'block h-12 rounded-lg border border-input bg-background px-3 text-base text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-ring aria-[invalid=true]:border-destructive';
export const INPUT = `${BOX} w-full`;

export type FieldErrors = Partial<Record<string, string>>;

/** A random key for retries, the same shape the server expects (base64url). */
export function randomKey(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The code's token, from the page address (/q/{token}). */
export function tokenFromPath(): string {
  return window.location.pathname.split('/')[2] ?? '';
}

const DRAFT_PREFIX = 'assetta_draft:';
const DRAFT_MAX_LENGTH = 4000;
const KEY_SHAPE = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * Keeps what was typed in this tab only (sessionStorage), so a reload, or a tab
 * a cheap phone closed to save memory, comes back as it was, with the same
 * retry key so nothing is sent twice. Only the fields in `keep` are saved: never
 * the ticks, the hidden bot field or the bot check. The draft is removed once
 * the form is sent, and the browser drops it when the tab closes. Returns the
 * function that removes it.
 */
export function useDraft<K extends string>(
  kind: 'apply' | 'report',
  fields: Record<K, unknown>,
  keep: readonly K[],
  key: string,
  restore: (saved: Partial<Record<K, string>>, key: string | null) => void
): () => void {
  const [name, setName] = useState<string | null>(null);
  const restoreRef = useRef(restore);
  useEffect(() => {
    restoreRef.current = restore;
  });

  useEffect(() => {
    const draftName = `${DRAFT_PREFIX}${kind}:${tokenFromPath()}`;
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(draftName) ?? 'null');
      if (saved && typeof saved === 'object') {
        const record = saved as Record<string, unknown>;
        const values: Partial<Record<K, string>> = {};
        for (const field of keep) {
          const value = record[field];
          if (typeof value === 'string' && value.length <= DRAFT_MAX_LENGTH) values[field] = value;
        }
        const savedKey = typeof record.key === 'string' && KEY_SHAPE.test(record.key) ? record.key : null;
        restoreRef.current(values, savedKey);
      }
    } catch {
      // No storage (a private window, or blocked): the form simply starts empty.
    }
    setName(draftName);
  }, [kind, keep]);

  useEffect(() => {
    if (!name) return;
    try {
      const value: Record<string, string> = { key };
      for (const field of keep) value[field] = String(fields[field] ?? '');
      sessionStorage.setItem(name, JSON.stringify(value));
    } catch {
      // Storage full or blocked: typing still works, only the safety copy is lost.
    }
  }, [name, fields, keep, key]);

  return useCallback(() => {
    if (!name) return;
    try {
      sessionStorage.removeItem(name);
    } catch {
      // Nothing to remove.
    }
  }, [name]);
}

/**
 * After a refused send, moves focus (and the screen) to the first answer that
 * needs fixing, rather than leaving people at the button wondering which one.
 */
export function useFocusFirstInvalid() {
  const formRef = useRef<HTMLFormElement>(null);
  const [signal, setSignal] = useState(0);
  useEffect(() => {
    if (signal > 0) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [signal]);
  return { formRef, focusFirstInvalid: useCallback(() => setSignal((value) => value + 1), []) };
}

/** The heading of a success screen. It takes focus, so the screen scrolls to it and screen readers read it. */
export function SuccessHeading({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <h2 ref={ref} tabIndex={-1} className={`text-xl font-bold text-brand-navy outline-none ${className}`}>
      {children}
    </h2>
  );
}

/** Marks an input invalid and points it at its message. */
export function errorProps(errors: FieldErrors, key: string) {
  return errors[key] ? { 'aria-invalid': true as const, 'aria-describedby': `${key}-error` } : {};
}

export function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-foreground">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <FieldError id={id} message={error} />}
    </div>
  );
}

export function FieldError({ id, message, className = '' }: { id: string; message: string; className?: string }) {
  return (
    <p id={`${id}-error`} className={`text-sm text-destructive ${className}`}>
      {message}
    </p>
  );
}

type PhoneProps = {
  label: string;
  countryLabel: string;
  hint: string;
  country: string;
  phone: string;
  errors: FieldErrors;
  onCountry: (value: string) => void;
  onPhone: (value: string) => void;
};

export function PhoneField({ label, countryLabel, hint, country, phone, errors, onCountry, onPhone }: PhoneProps) {
  return (
    <Field id="phone" label={label} error={errors.phone} hint={hint}>
      <div className="flex gap-2">
        <select aria-label={countryLabel} className={`${BOX} w-28 shrink-0 px-2`} value={country} onChange={(e) => onCountry(e.target.value)}>
          {countries.map((entry) => (
            <option key={entry.code} value={entry.code}>
              {entry.code} {entry.dial_code}
            </option>
          ))}
        </select>
        <input id="phone" className={`${BOX} min-w-0 flex-1`} type="tel" inputMode="tel" autoComplete="tel-national" maxLength={QR_LIMITS.phone}
          required value={phone} onChange={(e) => onPhone(e.target.value)} {...errorProps(errors, 'phone')} />
      </div>
    </Field>
  );
}

/** Hidden from people; bots that fill every field give themselves away. */
export function Honeypot({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
      <label htmlFor="hp_field">Leave this empty</label>
      <input id="hp_field" name="hp_field" tabIndex={-1} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

type Check = { key: string; label: string; checked: boolean; onChange: (checked: boolean) => void };

/** The consent and age boxes, with a link to the privacy notice. */
export function ConsentChecks({ checks, errors, privacyLabel }: { checks: Check[]; errors: FieldErrors; privacyLabel: string }) {
  return (
    <div className="space-y-1">
      {checks.map((check) => (
        <div key={check.key}>
          {/* The whole row is the tap target, at least 44px tall for thumbs on small phones. */}
          <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2.5 text-sm leading-relaxed">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[hsl(var(--primary))]" checked={check.checked}
              onChange={(e) => check.onChange(e.target.checked)} {...errorProps(errors, check.key)} />
            <span>{check.label}</span>
          </label>
          {errors[check.key] && <FieldError id={check.key} message={errors[check.key]!} className="mt-1 pl-8" />}
        </div>
      ))}
      <a href="/privacy" target="_blank" rel="noopener" className="inline-block py-2 pl-8 text-sm font-medium text-primary underline underline-offset-2">
        {privacyLabel}
      </a>
    </div>
  );
}

export function FormAlert({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
      {message}
    </p>
  );
}

export function SubmitButton({ busy, disabled, children }: { busy: boolean; disabled: boolean; children: ReactNode }) {
  return (
    <button type="submit" disabled={busy || disabled}
      className="flex h-12 w-full items-center justify-center rounded-lg bg-primary px-4 text-base font-semibold text-primary-foreground shadow-sm transition-opacity disabled:opacity-60">
      {busy && <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function UnavailableNotice({ message }: { message: string }) {
  return <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">{message}</p>;
}
