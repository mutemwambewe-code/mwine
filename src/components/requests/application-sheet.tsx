'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { Mail, Phone, Trash2, UserPlus } from 'lucide-react';
import { changeApplication, markApplicationApproved, removeApplication } from '@/app/actions/requests';
import { AddTenant, type TenantPrefill } from '@/components/tenants/add-tenant';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { displayPhone } from '@/lib/phone';
import { APPLICATION_STATUS_LABELS, QR_LIMITS } from '@/lib/qr/shared';
import type { ApplicationPatch, InboxApplication } from '@/lib/requests/shared';
import type { TenantApplicationStatus } from '@/lib/types';
import { SavingSpinner } from './parts';

/** Approved is set only by adding the tenant. */
const CHOOSABLE: TenantApplicationStatus[] = ['new', 'contacted', 'declined'];

type Props = {
  application: InboxApplication | null;
  onClose: () => void;
  onSaved: (application: InboxApplication) => void;
  onDeleted: (id: string) => void;
};

function Detail({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{value}</dd>
    </div>
  );
}

function when(iso: string, pattern = "d MMM yyyy 'at' HH:mm") {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : format(date, pattern);
}

export function ApplicationSheet({ application, onClose, onSaved, onDeleted }: Props) {
  const { user } = useUser();
  const { toast } = useToast();
  const [status, setStatus] = useState<TenantApplicationStatus>('new');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [adding, setAdding] = useState(false);
  const [prefill, setPrefill] = useState<TenantPrefill | undefined>();

  useEffect(() => {
    if (!application) return;
    setStatus(application.status);
    setNotes(application.notes ?? '');
  }, [application]);

  if (!application) return <Sheet open={false} />;

  const approved = application.status === 'approved';
  const patch: ApplicationPatch = {};
  if (!approved && status !== application.status) patch.status = status;
  if (notes.trim() !== (application.notes ?? '')) patch.notes = notes.trim();
  const changed = Object.keys(patch).length > 0;

  const call = async <T,>(work: (token: string) => Promise<{ ok: true; value: T } | { ok: false; message: string }>, done: (value: T) => void, failTitle: string) => {
    if (!user) return;
    setSaving(true);
    try {
      const result = await work(await user.getIdToken());
      if (!result.ok) {
        toast({ variant: 'destructive', title: failTitle, description: result.message });
        return;
      }
      done(result.value);
    } catch {
      toast({ variant: 'destructive', title: failTitle, description: 'Check your connection and try again.' });
    } finally {
      setSaving(false);
    }
  };

  const save = () =>
    call((token) => changeApplication(token, application.id, patch), (value) => {
      onSaved(value);
      toast({ title: 'Application updated' });
    }, 'Not saved');

  const remove = () =>
    call((token) => removeApplication(token, application.id), () => {
      onDeleted(application.id);
      toast({ title: 'Application deleted' });
    }, 'Not deleted');

  // The tenant now exists, so mark the application approved and link them.
  const approve = (tenantId: string) =>
    call((token) => markApplicationApproved(token, application.id, tenantId), (value) => {
      onSaved(value);
      toast({ title: 'Application approved', description: `${application.name} is now one of your tenants.` });
    }, 'Tenant added, but the application was not marked approved');

  const startAdding = () => {
    setPrefill({ name: application.name, phone: application.phone, email: application.email, propertyId: application.propertyId });
    setAdding(true);
  };

  return (
    <>
      <Sheet open={!adding} onOpenChange={(open) => !open && onClose()}>
        <SheetContent className="flex w-full flex-col p-0 sm:max-w-lg">
          <SheetHeader className="border-b p-6 text-left">
            <div className="flex flex-wrap items-center gap-2">
              {application.waitingList && <Badge variant="secondary">Waiting list</Badge>}
              <span className="font-mono text-xs text-muted-foreground">{application.reference}</span>
            </div>
            <SheetTitle>{application.name}</SheetTitle>
            <SheetDescription>Applied for {application.propertyName || 'a property'} {when(application.createdAt) && `on ${when(application.createdAt, 'd MMM yyyy')}`}</SheetDescription>
          </SheetHeader>

          <ScrollArea className="flex-1">
            <div className="space-y-6 p-6">
              <section className="flex flex-col gap-2">
                <a href={`tel:${application.phone}`} className="inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-2 hover:underline">
                  <Phone className="h-4 w-4" />
                  {displayPhone(application.phone)}
                </a>
                {application.email && (
                  <a href={`mailto:${application.email}`} className="inline-flex items-center gap-2 break-all text-sm font-medium text-primary underline-offset-2 hover:underline">
                    <Mail className="h-4 w-4 shrink-0" />
                    {application.email}
                  </a>
                )}
              </section>

              <dl className="grid grid-cols-2 gap-4">
                <Detail label="Looking for" value={application.desiredUnit} />
                <Detail label="Move in from" value={when(`${application.moveInDate}T00:00:00`, 'd MMM yyyy')} />
                <Detail label="People" value={String(application.occupants || '')} />
                <Detail label="Applied" value={when(application.createdAt)} />
              </dl>

              {application.message && (
                <section className="space-y-1">
                  <p className="text-xs text-muted-foreground">Message</p>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{application.message}</p>
                </section>
              )}

              {(application.repeats ?? 0) > 0 && (
                <p className="rounded-lg bg-muted p-3 text-xs">
                  The same phone applied {application.repeats} more {application.repeats === 1 ? 'time' : 'times'} within a day. Those were not saved separately.
                </p>
              )}

              {approved ? (
                <section className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <p className="font-semibold">Approved and added as a tenant.</p>
                  {application.tenantId && (
                    <Button asChild variant="link" className="h-auto p-0 text-emerald-900 dark:text-emerald-200">
                      <Link href={`/tenants/${application.tenantId}`}>Open tenant</Link>
                    </Button>
                  )}
                </section>
              ) : (
                <section className="space-y-3 rounded-xl border p-4">
                  <div>
                    <p className="font-semibold">Ready to let to {application.name.split(' ')[0]}?</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Add them as a tenant with their unit, rent and lease dates. The application is marked approved once they are saved.
                    </p>
                  </div>
                  <Button onClick={startAdding} disabled={saving}>
                    <UserPlus className="mr-2 h-4 w-4" />
                    Add as tenant
                  </Button>
                </section>
              )}

              {!approved && (
                <section className="space-y-2">
                  <Label htmlFor="application-status">Status</Label>
                  <Select value={status} onValueChange={(v) => setStatus(v as TenantApplicationStatus)}>
                    <SelectTrigger id="application-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CHOOSABLE.map((value) => (
                        <SelectItem key={value} value={value}>
                          {APPLICATION_STATUS_LABELS[value]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </section>
              )}

              <section className="space-y-2">
                <Label htmlFor="application-notes">Your notes</Label>
                <Textarea id="application-notes" rows={4} maxLength={QR_LIMITS.notes} value={notes} onChange={(e) => setNotes(e.target.value)}
                  placeholder="Only you see these." />
              </section>
            </div>
          </ScrollArea>

          <div className="flex items-center gap-2 border-t p-4">
            <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)} disabled={saving}>
              <Trash2 className="mr-2 h-4 w-4" />
              Delete
            </Button>
            <Button className="ml-auto" onClick={() => void save()} disabled={!changed || saving}>
              <SavingSpinner show={saving} />
              Save changes
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <AddTenant
        open={adding}
        onOpenChange={setAdding}
        prefill={prefill}
        onAdded={(tenantId) => {
          setAdding(false);
          void approve(tenantId);
        }}
      />

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this application?</AlertDialogTitle>
            <AlertDialogDescription>
              The applicant&apos;s details are removed from Assetta for good. Applications are deleted automatically 18 months after they arrive.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive hover:bg-destructive/90" onClick={() => void remove()}>
              Delete application
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
