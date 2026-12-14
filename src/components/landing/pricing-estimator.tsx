'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { PlanConfigurator, storePlan } from '@/components/billing/plan-configurator';
import { TRIAL_DAYS } from '@/lib/pricing';

export function PricingEstimator() {
  return (
    <PlanConfigurator>
      {(plan) => (
        <>
          <Link
            href="/signup"
            onClick={() => storePlan(plan)}
            className="flex h-12 items-center justify-center gap-2 rounded-lg bg-brand-orange px-5 font-bold text-brand-navy transition-colors hover:bg-[#FF8A3D] focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            Start {TRIAL_DAYS}-day free trial
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
          <p className="mt-3 text-center text-sm text-white/80">Start free — commit when you are ready.</p>
        </>
      )}
    </PlanConfigurator>
  );
}
