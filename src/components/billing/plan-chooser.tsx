'use client';

import { useEffect, useMemo, useState } from 'react';
import { useUser } from '@/firebase';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LencoPayment } from '@/components/billing/LencoPayment';
import { PlanConfigurator, readStoredPlan } from '@/components/billing/plan-configurator';
import { authHeaders } from '@/lib/auth-headers';
import { DEFAULT_PLAN, MAX_UNITS, formatNumber, parsePlan, recommendedSms, type PlanSelection } from '@/lib/pricing';
import type { UserProfile } from '@/lib/types';
import type { BillingSummary } from '@/lib/usage';

/**
 * Starts from the plan on file or the one chosen on the landing page, covering
 * at least the units in the account, the units already paid for, and any units
 * asked for in the link (?units=, from the "add more units" prompt).
 */
function startingPlan(summary: BillingSummary, actualUnits: number): PlanSelection {
  const asked = Number.parseInt(new URLSearchParams(window.location.search).get('units') ?? '', 10);
  const units = Math.min(MAX_UNITS, Math.max(actualUnits, summary.plan?.units ?? 0, Number.isNaN(asked) ? 0 : asked));
  const saved = summary.plan ?? parsePlan(readStoredPlan());
  return saved ? { ...saved, units } : { ...DEFAULT_PLAN, units, sms: recommendedSms(units) };
}

export function PlanChooser({ userProfile }: { userProfile: UserProfile }) {
  const { user } = useUser();
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    (async () => {
      try {
        const response = await fetch('/api/billing/summary', { headers: await authHeaders(user) });
        if (response.ok && !cancelled) setSummary(await response.json());
      } catch (error) {
        console.error('[PlanChooser] Could not load billing summary:', error);
      } finally {
        if (!cancelled) setIsLoaded(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  const reference = useMemo(() => `SUB-${userProfile.uid}-${attempt}`, [userProfile.uid, attempt]);

  if (!isLoaded) {
    return <p className="text-sm text-muted-foreground">Loading your plan...</p>;
  }

  if (!summary) {
    return <p className="text-sm text-destructive">We could not load your plan. Please refresh this page.</p>;
  }

  const billableUnits = Math.max(1, summary.actualUnits);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>This Month&apos;s Usage</CardTitle>
          <CardDescription>Your SMS and email allowances refresh at the start of each month.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <p>
            <span className="text-2xl font-bold">{formatNumber(summary.used.sms)}</span>
            <span className="text-muted-foreground"> of {formatNumber(summary.allowances.sms)} SMS used</span>
          </p>
          <p>
            <span className="text-2xl font-bold">{formatNumber(summary.used.email)}</span>
            <span className="text-muted-foreground"> of {formatNumber(summary.allowances.email)} emails used</span>
          </p>
        </CardContent>
      </Card>

      <div>
        <h2 className="text-xl font-bold">Choose Your Plan</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Your plan covers the units in your account, plus any you are about to add.
        </p>
        <PlanConfigurator initialPlan={startingPlan(summary, billableUnits)} minUnits={billableUnits}>
          {(plan, quote) => (
            <>
              <LencoPayment
                amount={quote.amountDue}
                plan={plan}
                reference={reference}
                firstName={userProfile.name?.split(' ')[0] || ''}
                lastName={userProfile.name?.split(' ').slice(1).join(' ') || ''}
                email={userProfile.email || undefined}
                autoOpen={false}
                className="w-full bg-brand-orange font-bold text-brand-navy hover:bg-[#FF8A3D]"
                onClose={() => setAttempt((current) => current + 1)}
              />
              {/* Refund and terms information the Electronic Communications and Transactions Act requires before payment (ss63, 66). */}
              <p className="mt-3 text-center text-xs leading-relaxed text-muted-foreground">
                By continuing you agree to the{' '}
                <a href="/terms" target="_blank" rel="noopener" className="font-semibold underline">
                  Terms of Service
                </a>{' '}
                and{' '}
                <a href="/refunds" target="_blank" rel="noopener" className="font-semibold underline">
                  Refund &amp; Cancellation Policy
                </a>
                . Plans do not renew automatically.
              </p>
            </>
          )}
        </PlanConfigurator>
      </div>
    </div>
  );
}
