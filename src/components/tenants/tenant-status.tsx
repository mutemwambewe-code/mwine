'use client';

import { startOfDay } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { leaseEndLabel, type LeaseLabel } from '@/lib/lease';
import type { Tenant } from '@/lib/types';
import { cn } from '@/lib/utils';

const RENT_VARIANT = { Paid: 'success', Pending: 'warning', Overdue: 'destructive' } as const;

const LEASE_TONE: Record<LeaseLabel['tone'], string> = {
  decide: 'border-amber-500/70 text-amber-700 dark:text-amber-400',
  calm: 'border-border text-muted-foreground',
  serious: 'border-destructive/60 text-destructive',
};

/**
 * A tenant's rent status, and once the lease has ended, a second badge with
 * the next step ("Lease ended", "Renewing", "Leaving 31 Dec"), so money owed
 * stays visible whatever happens to the lease.
 */
export function TenantStatus({
  tenant,
  className,
  badgeClassName = 'text-xs',
}: {
  tenant: Pick<Tenant, 'rentStatus' | 'leaseEndDate' | 'leaseEndPlan'>;
  className?: string;
  badgeClassName?: string;
}) {
  const lease = leaseEndLabel(tenant, startOfDay(new Date()));
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-1', className)}>
      <Badge variant={RENT_VARIANT[tenant.rentStatus] ?? 'secondary'} className={badgeClassName}>
        {tenant.rentStatus}
      </Badge>
      {lease && (
        <Badge variant="outline" className={cn(badgeClassName, 'whitespace-nowrap', LEASE_TONE[lease.tone])}>
          {lease.text}
        </Badge>
      )}
    </span>
  );
}
