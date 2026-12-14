'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Mail, Plus, Trash2 } from 'lucide-react';
import { COMPANY } from '@/lib/legal/company';
import { PROPERTY_TYPE_OPTIONS, propertyVocabulary } from '@/lib/property-vocabulary';
import {
  PLATFORM_FEE,
  TRIAL_DAYS,
  YEARLY_PAID_MONTHS,
  formatKwacha,
  formatNumber,
  fromNgwee,
  quoteMixedPortfolio,
  type BillingCycle,
  type PlanTier,
} from '@/lib/pricing';
import type { PropertyType } from '@/lib/types';
import { storePlan } from '@/components/billing/plan-configurator';
import { cn } from '@/lib/utils';

const CALCULATOR_TYPES = PROPERTY_TYPE_OPTIONS.filter((opt) => opt.value !== 'Other');

type PropertyLine = {
  id: string;
  type: PropertyType;
  units: number;
};

let nextLineCounter = 2;

export function MixedPropertyCalculator() {
  const [lines, setLines] = useState<PropertyLine[]>([
    { id: 'line-1', type: 'Apartment Complex', units: 12 },
  ]);
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [tierChoice, setTierChoice] = useState<'basic' | 'pro'>('pro');

  const calculation = useMemo(
    () => quoteMixedPortfolio(lines, { tier: tierChoice, cycle }),
    [lines, cycle, tierChoice]
  );

  function addLine() {
    const used = new Set(lines.map((l) => l.type));
    const nextType = CALCULATOR_TYPES.find((t) => !used.has(t.value))?.value ?? 'Boarding House';
    setLines((current) => [
      ...current,
      { id: `line-${nextLineCounter++}`, type: nextType, units: 6 },
    ]);
  }

  function updateLine(id: string, patch: Partial<PropertyLine>) {
    setLines((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line)));
  }

  function removeLine(id: string) {
    setLines((current) => (current.length > 1 ? current.filter((line) => line.id !== id) : current));
  }

  function persistSelection() {
    const mappedTier: PlanTier = calculation.isPortfolioScale ? 'portfolio' : tierChoice;
    storePlan({
      tier: mappedTier,
      units: Math.max(1, calculation.totalRawUnits),
      sms: calculation.smsQuantity,
      email: 500,
      cycle,
    });
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-white">
      <div className="border-b border-border px-5 py-5 sm:px-8">
        <h3 className="text-xl font-extrabold tracking-tight text-brand-navy">Mixed property calculator</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Add each property type you manage to estimate your monthly or yearly total. One unit is always one room,
          apartment, house, shop or office — never a bed space.
        </p>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6 p-5 sm:p-8">
          <div role="group" aria-label="Plan tier" className="grid grid-cols-2 gap-2 sm:max-w-sm">
            {([
              { key: 'basic', label: 'Basic', hint: 'Core tracking & invoices' },
              { key: 'pro', label: 'Pro', hint: 'Adds automations & SMS' },
            ] as const).map((option) => {
              const selected = tierChoice === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setTierChoice(option.key)}
                  className={cn(
                    'rounded-lg border px-4 py-2.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy',
                    selected
                      ? 'border-brand-navy bg-brand-navy text-white'
                      : 'border-border bg-white text-foreground hover:border-brand-navy/40'
                  )}
                >
                  <span className="block text-sm font-bold">{option.label}</span>
                  <span className={cn('block text-xs', selected ? 'text-white/75' : 'text-muted-foreground')}>
                    {option.hint}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-3">
            {lines.map((line, index) => {
              const priced = calculation.lines[index];
              const vocab = propertyVocabulary(line.type);
              return (
                <div
                  key={line.id}
                  className="grid items-end gap-3 rounded-xl border border-border bg-[#F4F6FB]/70 p-4 sm:grid-cols-[minmax(0,1fr)_7.5rem_auto]"
                >
                  <div>
                    <label htmlFor={`prop-type-${line.id}`} className="block text-xs font-semibold text-muted-foreground">
                      Property {index + 1} type
                    </label>
                    <select
                      id={`prop-type-${line.id}`}
                      value={line.type}
                      onChange={(event) => updateLine(line.id, { type: event.target.value as PropertyType })}
                      className="mt-1.5 h-10 w-full rounded-md border border-border bg-white px-3 text-sm font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-brand-navy"
                    >
                      {CALCULATOR_TYPES.map((type) => (
                        <option key={type.value} value={type.value}>
                          {type.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor={`prop-units-${line.id}`} className="block text-xs font-semibold text-muted-foreground">
                      Number of {vocab.unitPluralLower}
                    </label>
                    <input
                      id={`prop-units-${line.id}`}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={2000}
                      value={line.units}
                      onChange={(event) => {
                        const next = Number.parseInt(event.target.value, 10);
                        updateLine(line.id, { units: Number.isNaN(next) ? 1 : Math.max(1, Math.min(2000, next)) });
                      }}
                      className="mt-1.5 h-10 w-full rounded-md border border-border bg-white px-3 text-right text-sm font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-brand-navy"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <div className="text-left sm:text-right">
                      <p className="text-xs text-muted-foreground">Line cost</p>
                      <p className="text-sm font-bold text-brand-navy">
                        {calculation.isPortfolioScale ? 'Custom' : `${formatKwacha(priced?.amount ?? 0)}/mo`}
                      </p>
                    </div>
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLine(line.id)}
                        aria-label={`Remove property ${index + 1}`}
                        className="flex h-10 w-10 items-center justify-center rounded-md border border-border bg-white text-muted-foreground transition-colors hover:border-red-300 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={addLine}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-white px-4 text-sm font-semibold text-brand-navy transition-colors hover:border-brand-navy/50"
          >
            <Plus className="h-4 w-4" aria-hidden />
            Add another property type
          </button>
        </div>

        <aside className="flex flex-col bg-brand-navy p-5 text-white sm:p-8">
          <div role="group" aria-label="Billing cycle" className="grid grid-cols-2 gap-1 rounded-lg bg-white/10 p-1 text-sm font-semibold">
            {(['monthly', 'yearly'] as BillingCycle[]).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={cycle === option}
                onClick={() => setCycle(option)}
                className={cn(
                  'rounded-md py-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange',
                  cycle === option ? 'bg-white text-brand-navy' : 'text-white/80 hover:text-white'
                )}
              >
                {option === 'monthly' ? 'Monthly' : 'Yearly'}
              </button>
            ))}
          </div>

          {calculation.isPortfolioScale ? (
            <div className="mt-6 flex flex-1 flex-col">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-orange">Portfolio</p>
              <p className="mt-2 text-3xl font-extrabold tracking-tight">Talk to us</p>
              <p className="mt-2 text-sm leading-relaxed text-white/80">
                For {formatNumber(calculation.totalRawUnits)} units across your properties, we prepare a tailored
                Portfolio quote with setup support and custom branding.
              </p>
              <div className="mt-6 lg:mt-auto lg:pt-6">
                <a
                  href={`mailto:${COMPANY.email}?subject=Mwine%20Portfolio%20quote`}
                  className="flex h-12 items-center justify-center gap-2 rounded-lg bg-brand-orange px-5 font-bold text-brand-navy transition-colors hover:bg-[#FF8A3D]"
                >
                  <Mail className="h-4 w-4" aria-hidden />
                  Talk to us
                </a>
              </div>
            </div>
          ) : (
            <>
              <p className="mt-6 text-xs font-semibold uppercase tracking-wider text-brand-orange">
                Estimated {tierChoice === 'basic' ? 'Basic' : 'Pro'} plan
              </p>
              <p className="mt-1 text-4xl font-extrabold tracking-tight">
                {formatKwacha(calculation.amountDue)}
                <span className="ml-1 text-base font-medium text-white/70">/{cycle === 'yearly' ? 'year' : 'month'}</span>
              </p>
              <p className="mt-1 text-sm text-white/80">
                {cycle === 'yearly'
                  ? `${YEARLY_PAID_MONTHS} months for 12 months of Mwine`
                  : `${formatKwacha(calculation.yearlyTotal)} a year on yearly billing`}
              </p>

              <dl className="mt-6 space-y-2 border-t border-white/15 pt-5 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-white/80">Platform fee</dt>
                  <dd className="shrink-0 font-semibold">{formatKwacha(PLATFORM_FEE)}</dd>
                </div>
                {calculation.lines.map((line, index) => {
                  const vocab = propertyVocabulary(line.type);
                  return (
                    <div key={`${line.type}-${index}`} className="flex justify-between gap-4">
                      <dt className="text-white/80">
                        {line.type} ({formatNumber(line.units)} {vocab.unitPluralLower})
                      </dt>
                      <dd className="shrink-0 font-semibold">{formatKwacha(line.amount)}</dd>
                    </div>
                  );
                })}
                {calculation.smsQuantity > 0 && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-white/80">Suggested {formatNumber(calculation.smsQuantity)} SMS</dt>
                    <dd className="shrink-0 font-semibold">{formatKwacha(fromNgwee(calculation.smsNgwee))}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-4 border-t border-white/15 pt-2">
                  <dt className="text-white/80">Estimated monthly total</dt>
                  <dd className="shrink-0 font-semibold">{formatKwacha(calculation.monthlyTotal)}</dd>
                </div>
              </dl>

              <div className="mt-6 lg:mt-auto lg:pt-6">
                <Link
                  href="/signup"
                  onClick={persistSelection}
                  className="flex h-12 items-center justify-center gap-2 rounded-lg bg-brand-orange px-5 font-bold text-brand-navy transition-colors hover:bg-[#FF8A3D] focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  Start {TRIAL_DAYS}-day free trial
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
                <p className="mt-3 text-center text-xs text-white/75">
                  Start free for {TRIAL_DAYS} days. Commit when you are ready.
                </p>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
