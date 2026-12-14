'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Building, Sparkles } from 'lucide-react';
import { useProperties } from '@/components/properties/property-provider';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useUser } from '@/firebase';
import { authHeaders } from '@/lib/auth-headers';
import { formatNumber } from '@/lib/pricing';
import { checkUnitsFit, countUnits, type UnitCheck } from '@/lib/unit-allowance';

/**
 * Stops a paid account adding more units than its plan covers, and offers to
 * update the plan instead. The limit comes from /api/billing/summary; the unit
 * count from the properties already loaded. Sending is also blocked on the
 * server when an account holds more units than it paid for (reserveUsage).
 */
type Allowance = {
  /** Null while loading or when there is no limit. */
  limit: number | null;
  current: number;
  /** True when `adding` units fit; otherwise shows the "update your plan" prompt and returns false. */
  ensureRoomFor: (adding: number) => boolean;
};

const AllowanceContext = createContext<Allowance | null>(null);

export function UnitAllowanceProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const { properties } = useProperties();
  const [limit, setLimit] = useState<number | null>(null);
  const [blocked, setBlocked] = useState<Extract<UnitCheck, { ok: false }> | null>(null);
  const fetchedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!user || fetchedFor.current === user.uid) return;
    fetchedFor.current = user.uid;
    (async () => {
      try {
        const response = await fetch('/api/billing/summary', { headers: await authHeaders(user) });
        if (!response.ok) return;
        const summary = (await response.json()) as { unitLimit?: number | null };
        setLimit(typeof summary.unitLimit === 'number' ? summary.unitLimit : null);
      } catch {
        // No limit known: adding is allowed, and the server still blocks sending if units exceed the plan.
      }
    })();
  }, [user]);

  const current = useMemo(() => countUnits(properties), [properties]);

  const ensureRoomFor = useCallback(
    (adding: number) => {
      const check = checkUnitsFit(limit, current, adding);
      if (check.ok) return true;
      setBlocked(check);
      return false;
    },
    [limit, current]
  );

  const value = useMemo(() => ({ limit, current, ensureRoomFor }), [limit, current, ensureRoomFor]);

  return (
    <AllowanceContext.Provider value={value}>
      {children}
      <AlertDialog open={blocked !== null} onOpenChange={(open) => !open && setBlocked(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10">
              <Building className="h-5 w-5 text-primary" />
            </div>
            <AlertDialogTitle>Make room for more units</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>
                  Your plan covers {formatNumber(blocked?.limit ?? 0)} {blocked?.limit === 1 ? 'unit' : 'units'}, and you have{' '}
                  {formatNumber(blocked?.current ?? 0)}. To add these, update your plan to {formatNumber(blocked?.needed ?? 0)} units.
                </p>
                <p>Growing your plan adds to the time you have left, so you never lose any remaining days.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not now</AlertDialogCancel>
            <Button asChild>
              <Link href={`/billing?units=${blocked?.needed ?? ''}`} onClick={() => setBlocked(null)}>
                <Sparkles className="mr-2 h-4 w-4" />
                Grow your plan
              </Link>
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AllowanceContext.Provider>
  );
}

/** Outside the provider (public pages, tests) everything fits. */
export function useUnitAllowance(): Allowance {
  return useContext(AllowanceContext) ?? { limit: null, current: 0, ensureRoomFor: () => true };
}
