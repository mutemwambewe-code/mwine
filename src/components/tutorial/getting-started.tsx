'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ChevronDown, Circle, PlayCircle, X } from 'lucide-react';
import { getAutomationSettings } from '@/app/actions/automation';
import { useProperties } from '@/components/properties/property-provider';
import { useTenants } from '@/components/tenants/tenant-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useUser } from '@/firebase';
import { useRentPaymentDetails } from '@/hooks/use-rent-payment-details';
import { isAnyAutomationOn } from '@/lib/automation/settings';
import { PROPERTY_TYPE_OPTIONS, propertyVocabulary } from '@/lib/property-vocabulary';
import { hasRentPaymentDetails } from '@/lib/rent-payment-details';
import type { WalkthroughId } from '@/lib/walkthroughs';
import { cn } from '@/lib/utils';
import { useTutorial } from './tutorial-provider';

type Step = {
  id: string;
  title: string;
  why: string;
  href: string;
  action: string;
  walkthroughId?: WalkthroughId;
  done: boolean;
};

/**
 * Guided onboarding & "Get set up" checklist on the dashboard.
 *
 * First asks what kind of properties the landlord manages (skippable) so
 * checklist wording and guided walkthroughs adapt immediately. Each step ticks
 * off from live data and disappears once all steps are complete.
 */
export function GettingStarted() {
  const { user } = useUser();
  const { properties, isInitialized: propertiesReady } = useProperties();
  const { tenants, isInitialized: tenantsReady } = useTenants();
  const { details, isLoading: detailsLoading } = useRentPaymentDetails();
  const {
    checklistHidden,
    hideChecklist,
    startWalkthrough,
    startTour,
    preferredPropertyType,
    setPreferredPropertyType,
  } = useTutorial();
  const [automationsOn, setAutomationsOn] = useState<boolean | null>(null);
  const [collapsed, setCollapsed] = useState(false);

  // Asked once, and only while the checklist is showing.
  useEffect(() => {
    if (!user || checklistHidden || automationsOn !== null) return;
    let cancelled = false;
    (async () => {
      try {
        const result = await getAutomationSettings(await user.getIdToken());
        if (!cancelled) setAutomationsOn(result.ok ? isAnyAutomationOn(result.settings) : false);
      } catch {
        if (!cancelled) setAutomationsOn(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, checklistHidden, automationsOn]);

  const firstProperty = properties[0];
  const vocab = useMemo(
    () => propertyVocabulary(preferredPropertyType ?? firstProperty ?? 'Apartment Complex'),
    [preferredPropertyType, firstProperty]
  );

  const hasRecordedPayment = useMemo(
    () => tenants.some((tenant) => Array.isArray(tenant.paymentHistory) && tenant.paymentHistory.length > 0),
    [tenants]
  );

  const steps: Step[] = useMemo(
    () => [
      {
        id: 'property',
        title: 'Add your first property',
        why: `Choose its type and enter your ${vocab.unitPluralLower}.`,
        href: '/properties?dialog=add-property',
        action: 'Add property',
        walkthroughId: 'add-property',
        done: properties.length > 0,
      },
      {
        id: 'tenant',
        title: `Add a ${vocab.occupantLower}, or share your QR code`,
        why: `Place someone in a ${vocab.unitLower}, or let them apply straight from your property QR code.`,
        href: '/tenants?dialog=add-tenant',
        action: `Add ${vocab.occupantLower}`,
        walkthroughId: 'add-tenant',
        done: tenants.length > 0,
      },
      {
        id: 'first-payment',
        title: 'Record your first payment',
        why: 'Log a payment and watch your dashboard paid and arrears figures update live.',
        href: tenants[0] ? `/tenants/${tenants[0].id}` : '/tenants',
        action: 'Record payment',
        walkthroughId: 'record-payment',
        done: hasRecordedPayment,
      },
      {
        id: 'automations',
        title: 'Switch on a rent reminder',
        why: 'Turn on one automation so SMS and email reminders go out for you each morning.',
        href: '/automations',
        action: 'Set up',
        walkthroughId: 'send-message',
        done: automationsOn === true,
      },
      {
        id: 'payments',
        title: 'Add how tenants pay you',
        why: 'Show your mobile money or bank details on every invoice you send.',
        href: '/settings?tab=payments',
        action: 'Add details',
        done: hasRentPaymentDetails(details),
      },
    ],
    [properties.length, tenants, hasRecordedPayment, automationsOn, details, vocab]
  );

  const ready = propertiesReady && tenantsReady && !detailsLoading && automationsOn !== null;
  const doneCount = steps.filter((step) => step.done).length;
  if (checklistHidden || !ready || doneCount === steps.length) return null;
  const next = steps.find((step) => !step.done);
  const showTypeQuestion = properties.length === 0 && !preferredPropertyType;

  return (
    <Card className="overflow-hidden border-primary/20 bg-card">
      <CardContent className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#B8480A]">Get set up</p>
            <h2 className="mt-1 text-lg font-bold leading-snug">
              {doneCount === 0
                ? 'Welcome to Mwine. Five quick steps to get your portfolio live.'
                : `${doneCount} of ${steps.length} done. Next: ${next?.title.toLowerCase()}.`}
            </h2>
            <div className="mt-3 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-muted" aria-hidden>
              <div
                className="h-full rounded-full bg-[#F97420] transition-all duration-500"
                style={{ width: `${(doneCount / steps.length) * 100}%` }}
              />
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? 'Show setup steps' : 'Fold setup steps away'}
            aria-expanded={!collapsed}
          >
            <ChevronDown className={cn('h-4 w-4 transition-transform', collapsed && '-rotate-90')} />
          </Button>
          <Button variant="ghost" size="icon" onClick={hideChecklist} aria-label="Skip setup checklist">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {!collapsed && (
          <>
            {showTypeQuestion && (
              <div className="mt-4 rounded-xl border border-border bg-muted/40 p-3.5">
                <p className="text-sm font-semibold">First, what kind of properties do you manage?</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  This tailors your setup tips and walkthroughs to the right terms (you can mix types anytime).
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {PROPERTY_TYPE_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setPreferredPropertyType(option.value)}
                      className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:bg-primary/5"
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <ol className="mt-4 grid gap-2 md:grid-cols-2">
              {steps.map((step) => (
                <li
                  key={step.id}
                  className={cn('flex items-center gap-3 rounded-xl border bg-background p-3', step.done && 'opacity-60')}
                >
                  {step.done ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Done" />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-muted-foreground" aria-label="To do" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-sm font-semibold', step.done && 'line-through decoration-muted-foreground/50')}>
                      {step.title}
                    </p>
                    <p className="text-xs text-muted-foreground">{step.why}</p>
                  </div>
                  {!step.done && (
                    <div className="flex shrink-0 items-center gap-1">
                      {step.walkthroughId && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-primary"
                          title={`Guided walkthrough: ${step.title}`}
                          aria-label={`Guide me: ${step.title}`}
                          onClick={() => startWalkthrough(step.walkthroughId!)}
                        >
                          <PlayCircle className="h-4 w-4" />
                        </Button>
                      )}
                      <Button asChild size="sm" variant={step.id === next?.id ? 'default' : 'outline'}>
                        <Link href={step.href}>{step.action}</Link>
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ol>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-4">
                {properties.length === 0 && (
                  <Link
                    href="/welcome"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#B8480A] hover:underline"
                  >
                    Open 2-minute setup wizard →
                  </Link>
                )}
                <button
                  type="button"
                  onClick={startTour}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  <PlayCircle className="h-4 w-4" />
                  Start interactive walkthrough
                </button>
              </div>
              <button
                type="button"
                onClick={hideChecklist}
                className="text-xs text-muted-foreground hover:text-foreground hover:underline"
              >
                Skip for now (resume anytime from Help)
              </button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
