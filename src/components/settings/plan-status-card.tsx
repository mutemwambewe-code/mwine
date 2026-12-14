'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Crown, ShieldCheck, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useUser } from '@/firebase';
import { useSubscription } from '@/hooks/use-subscription';
import { authHeaders } from '@/lib/auth-headers';
import { formatDocDate } from '@/lib/documents/format';
import { PLANS, formatNumber } from '@/lib/pricing';

type Summary = { plan: { tier: string; units: number; cycle: string } | null; actualUnits: number };

/** The account's real plan, read from the same sources the server uses for access. */
export function PlanStatusCard() {
  const { user } = useUser();
  const { subscription, isLoading } = useSubscription();
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch('/api/billing/summary', { headers: await authHeaders(user) });
        if (response.ok && !cancelled) setSummary(await response.json());
      } catch {
        // The card still shows the access status without the plan name.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (isLoading) return <Skeleton className="h-[220px] w-full rounded-2xl" />;

  const planName = PLANS.find((plan) => plan.key === summary?.plan?.tier)?.name;
  const renews = subscription.current_period_end ? formatDocDate(subscription.current_period_end) : '';

  let icon = <ShieldCheck className="h-6 w-6 text-primary-foreground" />;
  let title = 'No active plan';
  let line = 'Choose your plan to continue with Mwine.';
  let detail = '';
  let cta: { label: string; href: string } | null = { label: 'Continue with Mwine', href: '/billing' };

  if (subscription.isAdmin) {
    icon = <Crown className="h-6 w-6 text-primary-foreground" />;
    title = 'Owner access';
    line = 'Every feature, with no limits.';
    cta = null;
  } else if (subscription.isActive) {
    title = planName ?? 'Active plan';
    line = renews ? `Renews ${renews}` : 'Active';
    detail = summary?.plan ? `Covers ${formatNumber(summary.plan.units)} unit${summary.plan.units === 1 ? '' : 's'}, billed ${summary.plan.cycle}.` : '';
    cta = { label: 'Grow or manage plan', href: '/billing' };
  } else if (subscription.isTrial) {
    icon = <Sparkles className="h-6 w-6 text-primary-foreground" />;
    title = 'Free trial';
    line = subscription.trial_end_date ? `Ends ${formatDocDate(subscription.trial_end_date)}` : 'In progress';
    detail = 'Ready to make Mwine yours? Choose your plan anytime — remaining trial days carry over.';
    cta = { label: 'Commit to Mwine', href: '/billing' };
  }

  return (
    <Card className="border-primary/20 bg-primary/5 shadow-xl shadow-primary/10 glass-card">
      <CardHeader className="pb-3 text-center">
        <div className="mb-4 flex justify-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary shadow-lg shadow-primary/30">{icon}</div>
        </div>
        <CardTitle className="text-xl font-bold text-primary">{title}</CardTitle>
        <CardDescription className="font-medium text-primary/70">{line}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pt-0 text-center">
        {detail && <p className="text-sm leading-relaxed text-foreground/80">{detail}</p>}
        {cta && (
          <Button asChild variant="outline" className="w-full rounded-xl font-semibold">
            <Link href={cta.href}>{cta.label}</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
