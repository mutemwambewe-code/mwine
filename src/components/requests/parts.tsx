'use client';

import { Loader2, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export const TICKET_STATUS_STYLES: Record<string, string> = {
  open: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  in_progress: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
  resolved: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
};

export const APPLICATION_STATUS_STYLES: Record<string, string> = {
  new: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  contacted: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
  approved: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  declined: 'bg-muted text-muted-foreground',
};

/** Whether the reporter's phone matched a tenant. A match is a phone match, not proof of identity. */
export function VerifiedBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <Badge variant="outline" className="gap-1 border-emerald-300 text-emerald-800 dark:border-emerald-800 dark:text-emerald-300">
      <ShieldCheck className="h-3 w-3" />
      Tenant&apos;s phone
    </Badge>
  ) : (
    <Badge variant="outline" className="gap-1 text-muted-foreground">
      <ShieldQuestion className="h-3 w-3" />
      Unverified
    </Badge>
  );
}

export function SavingSpinner({ show }: { show: boolean }) {
  return show ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null;
}
