'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ChevronDown, Circle, PlayCircle, X } from 'lucide-react';
import { getAutomationSettings } from '@/app/actions/automation';
import { useMessageLog } from '@/components/communication/message-log-provider';
import { useProperties } from '@/components/properties/property-provider';
import { useTenants } from '@/components/tenants/tenant-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useUser } from '@/firebase';
import { useRentPaymentDetails } from '@/hooks/use-rent-payment-details';
import { isAnyAutomationOn } from '@/lib/automation/settings';
import { hasRentPaymentDetails } from '@/lib/rent-payment-details';
import { propertyUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import { useTutorial } from './tutorial-provider';

type Step = { id: string; title: string; why: string; href: string; action: string; done: boolean };

/**
 * "Get set up" on the dashboard: six steps that tick themselves off from what
 * the landlord has really done, each with a button straight to the place to do
 * it. It folds away, can be hidden, and disappears once everything is done.
 */
export function GettingStarted() {
  const { user } = useUser();
  const { properties, isInitialized: propertiesReady } = useProperties();
  const { tenants, isInitialized: tenantsReady } = useTenants();
  const { messageLogs } = useMessageLog();
  const { details, isLoading: detailsLoading } = useRentPaymentDetails();
  const { checklistHidden, hideChecklist, startTour } = useTutorial();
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
  const steps: Step[] = useMemo(
    () => [
      {
        id: 'property',
        title: 'Add your first property',
        why: 'Everything in Assetta hangs off a property.',
        href: '/properties?dialog=add-property',
        action: 'Add property',
        done: properties.length > 0,
      },
      {
        id: 'units',
        title: 'Name its units',
        why: 'Flat 1, Shop A, Room 12: used on invoices, reports and QR codes.',
        href: firstProperty ? `/properties/${firstProperty.id}` : '/properties',
        action: 'Name units',
        done: properties.some((property) => propertyUnits(property) !== null),
      },
      {
        id: 'tenant',
        title: 'Add a tenant',
        why: 'With their rent and lease, so Assetta tracks who has paid.',
        href: '/tenants?dialog=add-tenant',
        action: 'Add tenant',
        done: tenants.length > 0,
      },
      {
        id: 'payments',
        title: 'Add how tenants pay you',
        why: 'Your mobile money or bank details, printed on every invoice.',
        href: '/settings?tab=payments',
        action: 'Add details',
        done: hasRentPaymentDetails(details),
      },
      {
        id: 'message',
        title: 'Send your first message',
        why: 'A welcome or a reminder, by SMS or email.',
        href: '/communication',
        action: 'Send message',
        done: messageLogs.some((log) => log.direction !== 'incoming'),
      },
      {
        id: 'automations',
        title: 'Switch on rent reminders',
        why: 'Assetta reminds tenants before rent is due, every month, for you.',
        href: '/automations',
        action: 'Set up',
        done: automationsOn === true,
      },
    ],
    [properties, firstProperty, tenants.length, details, messageLogs, automationsOn]
  );

  const ready = propertiesReady && tenantsReady && !detailsLoading && automationsOn !== null;
  const doneCount = steps.filter((step) => step.done).length;
  if (checklistHidden || !ready || doneCount === steps.length) return null;
  const next = steps.find((step) => !step.done);

  return (
    <Card className="overflow-hidden border-primary/20 bg-gradient-to-br from-primary/[0.04] to-transparent">
      <CardContent className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#C2410C]">Get set up</p>
            <h2 className="mt-1 text-lg font-bold leading-snug">
              {doneCount === 0 ? 'Welcome to Assetta. Six steps to a portfolio that runs itself.' : `${doneCount} of ${steps.length} done. Next: ${next?.title.toLowerCase()}.`}
            </h2>
            <div className="mt-3 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full rounded-full bg-[#F97420] transition-all duration-500" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? 'Show the steps' : 'Fold the steps away'} aria-expanded={!collapsed}>
            <ChevronDown className={cn('h-4 w-4 transition-transform', collapsed && '-rotate-90')} />
          </Button>
          <Button variant="ghost" size="icon" onClick={hideChecklist} aria-label="Hide the checklist">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {!collapsed && (
          <>
            <ol className="mt-4 grid gap-2 md:grid-cols-2">
              {steps.map((step) => (
                <li key={step.id} className={cn('flex items-center gap-3 rounded-xl border bg-card p-3', step.done && 'opacity-60')}>
                  {step.done ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Done" />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-muted-foreground" aria-label="To do" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-sm font-semibold', step.done && 'line-through decoration-muted-foreground/50')}>{step.title}</p>
                    <p className="text-xs text-muted-foreground">{step.why}</p>
                  </div>
                  {!step.done && (
                    <Button asChild size="sm" variant={step.id === next?.id ? 'default' : 'outline'} className="shrink-0">
                      <Link href={step.href}>{step.action}</Link>
                    </Button>
                  )}
                </li>
              ))}
            </ol>
            <button type="button" onClick={startTour} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
              <PlayCircle className="h-4 w-4" />
              New here? Take the one-minute tour
            </button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
