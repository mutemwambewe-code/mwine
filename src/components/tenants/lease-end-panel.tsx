'use client';

import { useState, type FormEvent } from 'react';
import { addDays, addYears, format, isAfter, isValid, parseISO, startOfDay } from 'date-fns';
import { deleteField } from 'firebase/firestore';
import { CalendarClock, Gavel, LogOut, RefreshCw, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { readLeaseEndPlan, type LeaseEndChoice } from '@/lib/lease';
import type { Tenant } from '@/lib/types';
import { useTenants } from './tenant-provider';

const CHOICES: { value: LeaseEndChoice; label: string; hint: string; icon: LucideIcon }[] = [
  { value: 'renewing', label: 'Renewing', hint: 'You are agreeing a new lease', icon: RefreshCw },
  { value: 'leaving', label: 'Moving out', hint: 'Notice given, leaving on a date', icon: LogOut },
  { value: 'eviction', label: 'Eviction in progress', hint: 'Notice served, legal steps under way', icon: Gavel },
];

const ymd = (date: Date) => format(date, 'yyyy-MM-dd');
const longDate = (value: string) => {
  const date = parseISO(value);
  return isValid(date) ? format(date, 'd MMMM yyyy') : value;
};

/**
 * Shown on a tenant's page once their lease has ended. The landlord records
 * what happens next; the tenant list then shows it beside the rent status.
 * Saves go through the tenant provider and show at once, even offline.
 */
export function LeaseEndPanel({ tenant }: { tenant: Tenant }) {
  const { updateTenant } = useTenants();
  const { toast } = useToast();
  const plan = readLeaseEndPlan(tenant.leaseEndPlan);
  const [changing, setChanging] = useState(false);
  const [pickingMoveOut, setPickingMoveOut] = useState(false);
  const [moveOut, setMoveOut] = useState('');
  const today = startOfDay(new Date());
  const endDate = parseISO(tenant.leaseEndDate);
  const [newEnd, setNewEnd] = useState(() => ymd(addYears(isValid(endDate) ? endDate : today, 1)));
  const firstName = tenant.name.trim().split(/\s+/)[0] || tenant.name;
  const place = tenant.unit ? `${tenant.unit}, ${tenant.property}` : tenant.property;

  const save = (patch: Record<string, unknown>, title: string) => {
    // Not awaited: the change shows at once and syncs when the connection allows.
    Promise.resolve(updateTenant({ ...tenant, ...patch } as Tenant)).catch(() =>
      toast({ variant: 'destructive', title: 'Not saved', description: 'Check your connection and try again.' })
    );
    toast({ title });
    setChanging(false);
    setPickingMoveOut(false);
  };

  const choose = (choice: LeaseEndChoice) => {
    if (choice === 'leaving') {
      setPickingMoveOut(true);
      setMoveOut(plan?.moveOutDate ?? '');
      return;
    }
    save({ leaseEndPlan: { choice, updatedAt: new Date().toISOString() } }, choice === 'renewing' ? 'Marked as renewing' : 'Marked as eviction in progress');
  };

  const saveMoveOut = (event: FormEvent) => {
    event.preventDefault();
    if (!moveOut) return;
    save({ leaseEndPlan: { choice: 'leaving', moveOutDate: moveOut, updatedAt: new Date().toISOString() } }, `Moving out on ${longDate(moveOut)}`);
  };

  const extend = (event: FormEvent) => {
    event.preventDefault();
    const date = parseISO(newEnd);
    if (!isValid(date) || !isAfter(date, today)) return;
    save({ leaseEndDate: newEnd, leaseEndPlan: deleteField() }, `Lease extended to ${longDate(newEnd)}`);
  };

  const showChoices = (!plan || changing) && !pickingMoveOut;
  const moveOutPassed = plan?.choice === 'leaving' && plan.moveOutDate && isAfter(today, parseISO(plan.moveOutDate));

  return (
    <Card className="border-amber-500/40 bg-amber-500/[0.04]">
      <CardContent className="space-y-4 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden />
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">Lease ended on {longDate(tenant.leaseEndDate)}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {showChoices || !plan
                ? `${firstName} is still listed at ${place}, so rent keeps falling due each month. What happens next?`
                : plan.choice === 'renewing'
                  ? 'Renewal under way. Once it is agreed, set the new end date and automatic reminders start again.'
                  : plan.choice === 'eviction'
                    ? `Eviction in progress. Rent keeps falling due while ${firstName} stays.`
                    : moveOutPassed
                      ? `The move-out date (${longDate(plan.moveOutDate!)}) has passed. Once the keys are back and the account is settled, remove ${firstName} to free the unit.`
                      : `${firstName} is moving out on ${longDate(plan.moveOutDate ?? '')}. Rent stops falling due from that day.`}
            </p>
          </div>
          {plan && !showChoices && !pickingMoveOut && (
            <Button variant="ghost" size="sm" onClick={() => setChanging(true)}>
              Change
            </Button>
          )}
        </div>

        {showChoices && (
          <div role="group" aria-label="What happens next" className="grid gap-2 sm:grid-cols-3">
            {CHOICES.map(({ value, label, hint, icon: Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => choose(value)}
                aria-pressed={plan?.choice === value}
                className="flex items-start gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:border-foreground/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary aria-pressed:bg-primary/5"
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <span>
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="block text-xs text-muted-foreground">{hint}</span>
                </span>
              </button>
            ))}
          </div>
        )}

        {pickingMoveOut && (
          <form onSubmit={saveMoveOut} className="flex flex-wrap items-end gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="move-out-date">Moving out on</Label>
              <Input id="move-out-date" type="date" className="w-44" value={moveOut} min={tenant.leaseStartDate} onChange={(e) => setMoveOut(e.target.value)} required />
            </div>
            <Button type="submit" disabled={!moveOut}>
              Save
            </Button>
            <Button type="button" variant="ghost" onClick={() => setPickingMoveOut(false)}>
              Cancel
            </Button>
          </form>
        )}

        {plan?.choice === 'renewing' && !showChoices && (
          <form onSubmit={extend} className="flex flex-wrap items-end gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="new-lease-end">New end date</Label>
              <Input id="new-lease-end" type="date" className="w-44" value={newEnd} min={ymd(addDays(today, 1))} onChange={(e) => setNewEnd(e.target.value)} required />
            </div>
            <Button type="submit">Extend the lease</Button>
          </form>
        )}

        {plan?.choice === 'eviction' && !showChoices && (
          <p className="rounded-lg border bg-card p-3 text-xs leading-relaxed text-muted-foreground">
            An eviction needs written notice and, if the tenant stays on, a court order. Never lock a tenant out or remove their
            belongings yourself, and take legal advice before you act. Every message you send through Assetta is kept in Message Logs.
          </p>
        )}

        {plan?.choice !== 'renewing' && (
          <p className="text-xs text-muted-foreground">Automatic rent reminders stop once a lease ends. You can still send one yourself.</p>
        )}
      </CardContent>
    </Card>
  );
}
