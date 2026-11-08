'use client';

import { cn } from '@/lib/utils';
import { useRequestCounts } from './use-request-counts';

/** New applications plus reports not yet picked up, next to the Requests link. Hidden at zero. */
export function RequestCountBadge({ variant }: { variant: 'dot' | 'pill' }) {
  const counts = useRequestCounts();
  const total = counts ? counts.applications + counts.tickets : 0;
  if (!total) return null;
  const label = total > 99 ? '99+' : String(total);
  return (
    <span
      aria-label={`${total} new`}
      className={cn(
        'flex items-center justify-center rounded-full bg-brand-orange font-bold text-brand-navy',
        variant === 'dot' ? 'absolute -right-1 -top-1 h-5 min-w-5 px-1 text-[10px] ring-2 ring-sidebar' : 'ml-auto h-6 min-w-6 px-2 text-xs'
      )}
    >
      {label}
    </span>
  );
}
