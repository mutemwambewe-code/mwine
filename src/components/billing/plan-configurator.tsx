'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import {
  DEFAULT_PLAN,
  MAX_UNITS,
  METERED_FEATURES,
  PLANS,
  YEARLY_PAID_MONTHS,
  formatKwacha,
  formatNumber,
  quotePlan,
  recommendedSms,
  type BillingCycle,
  type MeteredKey,
  type PlanQuote,
  type PlanSelection,
} from '@/lib/pricing';

const SLIDER_MAX_UNITS = 500;
const STORED_PLAN_KEY = 'assetta-plan';

/** Remembers a plan from the landing page so /billing can start from it. */
export function storePlan(plan: PlanSelection) {
  try {
    localStorage.setItem(STORED_PLAN_KEY, JSON.stringify(plan));
  } catch {
    // The plan can be chosen again on /billing.
  }
}

export function readStoredPlan(): unknown {
  try {
    return JSON.parse(localStorage.getItem(STORED_PLAN_KEY) ?? 'null');
  } catch {
    return null;
  }
}

type PlanConfiguratorProps = {
  initialPlan?: PlanSelection;
  /**
   * On /billing, the units already in the account: the plan can cover more (for
   * units about to be added) but never fewer. Leave unset for an estimate on the
   * landing page.
   */
  minUnits?: number;
  children: (plan: PlanSelection, quote: PlanQuote) => ReactNode;
};

export function PlanConfigurator({ initialPlan = DEFAULT_PLAN, minUnits, children }: PlanConfiguratorProps) {
  const [plan, setPlan] = useState<PlanSelection>(initialPlan);
  const [unitsText, setUnitsText] = useState(String(initialPlan.units));
  const [smsChosen, setSmsChosen] = useState(initialPlan !== DEFAULT_PLAN);

  const quote = useMemo(() => quotePlan(plan), [plan]);
  const suggestedSms = recommendedSms(plan.units);

  function setUnits(units: number) {
    const clamped = Math.min(MAX_UNITS, Math.max(minUnits ?? 1, units));
    setPlan((current) => ({
      ...current,
      units: clamped,
      sms: smsChosen ? current.sms : recommendedSms(clamped),
    }));
    return clamped;
  }

  function chooseFeature(key: MeteredKey, quantity: number) {
    if (key === 'sms') setSmsChosen(true);
    setPlan((current) => ({ ...current, [key]: quantity }));
  }

  return (
    <div className="grid overflow-hidden rounded-2xl border border-border bg-card shadow-sm lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-7 p-5 sm:p-8">
        <div role="group" aria-label="Plan" className="grid gap-2 sm:grid-cols-3">
          {PLANS.map((option) => {
            const selected = plan.tier === option.key;
            return (
              <button
                key={option.key}
                type="button"
                aria-pressed={selected}
                onClick={() => setPlan((current) => ({ ...current, tier: option.key }))}
                className={cn(
                  'rounded-xl border p-4 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected
                    ? 'border-brand-orange bg-brand-orange/10 ring-1 ring-brand-orange'
                    : 'border-border hover:border-foreground/40'
                )}
              >
                <span className="block font-bold">{option.name}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">
                  From {formatKwacha(option.bands[0].rate)}/unit each month
                </span>
                <span className="mt-1.5 block text-xs leading-snug text-muted-foreground">
                  {option.summary}
                </span>
              </button>
            );
          })}
        </div>

        {minUnits === undefined ? (
          <div>
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="plan-units" className="font-semibold">
                Units in your portfolio
              </label>
              <input
                id="plan-units"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_UNITS}
                value={unitsText}
                onChange={(event) => {
                  setUnitsText(event.target.value);
                  const units = Number.parseInt(event.target.value, 10);
                  if (units >= 1) setUnits(units);
                }}
                onBlur={() => {
                  const units = Number.parseInt(unitsText, 10);
                  setUnitsText(String(setUnits(Number.isNaN(units) ? 1 : units)));
                }}
                className="h-10 w-24 rounded-lg border border-input bg-background px-3 text-right font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <input
              type="range"
              aria-label="Number of units"
              min={1}
              max={SLIDER_MAX_UNITS}
              value={Math.min(plan.units, SLIDER_MAX_UNITS)}
              onChange={(event) => setUnitsText(String(setUnits(Number(event.target.value))))}
              className="mt-4 w-full accent-[#F97420]"
            />
            <p className="mt-2 text-sm text-muted-foreground">
              A unit is any space with its own tenant and rent. Vacant units count, and you are billed on the units in
              your account.
            </p>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="plan-units" className="font-semibold">
                Units on your plan
              </label>
              <div className="flex items-center gap-1">
                <button type="button" aria-label="One fewer unit" disabled={plan.units <= minUnits}
                  onClick={() => setUnitsText(String(setUnits(plan.units - 1)))}
                  className="h-10 w-10 rounded-lg border border-input text-lg font-semibold disabled:opacity-40">
                  −
                </button>
                <input
                  id="plan-units"
                  type="number"
                  inputMode="numeric"
                  min={minUnits}
                  max={MAX_UNITS}
                  value={unitsText}
                  onChange={(event) => {
                    setUnitsText(event.target.value);
                    const units = Number.parseInt(event.target.value, 10);
                    if (units >= minUnits) setUnits(units);
                  }}
                  onBlur={() => {
                    const units = Number.parseInt(unitsText, 10);
                    setUnitsText(String(setUnits(Number.isNaN(units) ? minUnits : units)));
                  }}
                  className="h-10 w-20 rounded-lg border border-input bg-background px-3 text-center font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <button type="button" aria-label="One more unit" onClick={() => setUnitsText(String(setUnits(plan.units + 1)))}
                  className="h-10 w-10 rounded-lg border border-input text-lg font-semibold">
                  +
                </button>
              </div>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              You have {formatNumber(minUnits)} {minUnits === 1 ? 'unit' : 'units'} in Mwine. Vacant units count.
              {plan.units > minUnits
                ? ` This plan leaves room for ${formatNumber(plan.units - minUnits)} more.`
                : ' Add room here before adding more units.'}
            </p>
          </div>
        )}

        {METERED_FEATURES.map((feature) => (
          <fieldset key={feature.key}>
            <legend className="font-semibold">{feature.question}</legend>
            {feature.key === 'sms' && (
              <p className="mt-1 text-sm text-muted-foreground">
                We suggest {formatNumber(suggestedSms)}, which allows two reminders per unit.
              </p>
            )}
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {feature.options.map((option) => {
                const selected = plan[feature.key] === option.quantity;
                return (
                  <button
                    key={option.quantity}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => chooseFeature(feature.key, option.quantity)}
                    className={cn(
                      'rounded-lg border px-3 py-2.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected
                        ? 'border-brand-orange bg-brand-orange/10 ring-1 ring-brand-orange'
                        : 'border-border hover:border-foreground/40'
                    )}
                  >
                    <span className="block font-semibold">
                      {option.quantity === 0 ? 'None' : formatNumber(option.quantity)}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {option.price > 0 ? `+${formatKwacha(option.price)}` : option.quantity === 0 ? 'No SMS' : 'Included'}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>

      <aside className="flex flex-col bg-brand-navy p-5 text-white sm:p-8">
        <div role="group" aria-label="Billing cycle" className="grid grid-cols-2 gap-1 rounded-lg bg-white/10 p-1 text-sm font-semibold">
          {(['monthly', 'yearly'] as BillingCycle[]).map((cycle) => (
            <button
              key={cycle}
              type="button"
              aria-pressed={plan.cycle === cycle}
              onClick={() => setPlan((current) => ({ ...current, cycle }))}
              className={cn(
                'rounded-md py-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange',
                plan.cycle === cycle ? 'bg-white text-brand-navy' : 'text-white/80 hover:text-white'
              )}
            >
              {cycle === 'monthly' ? 'Monthly' : 'Yearly'}
            </button>
          ))}
        </div>

        <p className="mt-6 text-4xl font-extrabold tracking-tight">
          {formatKwacha(quote.amountDue)}
          <span className="ml-1 text-base font-medium text-white/70">/{plan.cycle === 'yearly' ? 'year' : 'month'}</span>
        </p>
        <p className="mt-1 min-h-[1.5rem] text-sm text-white/80">
          {plan.cycle === 'yearly'
            ? `${YEARLY_PAID_MONTHS} months for 12 months of Mwine`
            : `${formatKwacha(quote.monthlyTotal * YEARLY_PAID_MONTHS)} a year on yearly billing`}
        </p>

        <dl className="mt-6 space-y-2 border-t border-white/15 pt-5 text-sm">
          {quote.lines.map((line) => (
            <div key={line.label} className="flex justify-between gap-4">
              <dt className="text-white/80">{line.label}</dt>
              <dd className="shrink-0 font-semibold">{line.amount === 0 ? 'Included' : formatKwacha(line.amount)}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-4 border-t border-white/15 pt-2">
            <dt className="text-white/80">Monthly total</dt>
            <dd className="shrink-0 font-semibold">{formatKwacha(quote.monthlyTotal)}</dd>
          </div>
        </dl>

        <div className="mt-6 lg:mt-auto lg:pt-6">{children(plan, quote)}</div>
      </aside>
    </div>
  );
}
