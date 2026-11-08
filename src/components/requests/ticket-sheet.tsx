'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { Phone, Trash2 } from 'lucide-react';
import { changeTicket, removeTicket } from '@/app/actions/requests';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { displayPhone } from '@/lib/phone';
import { QR_LIMITS, TICKET_STATUSES, TICKET_STATUS_LABELS, TICKET_URGENCIES } from '@/lib/qr/shared';
import type { InboxTicket, InboxVendor, TicketPatch } from '@/lib/requests/shared';
import type { TicketStatus, TicketUrgency } from '@/lib/types';
import { SavingSpinner, VerifiedBadge } from './parts';

const NO_VENDOR = 'none';

type Props = {
  ticket: InboxTicket | null;
  vendors: InboxVendor[];
  onClose: () => void;
  onSaved: (ticket: InboxTicket) => void;
  onDeleted: (id: string) => void;
};

function when(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : format(date, "d MMM yyyy 'at' HH:mm");
}

export function TicketSheet({ ticket, vendors, onClose, onSaved, onDeleted }: Props) {
  const { user } = useUser();
  const { toast } = useToast();
  const [status, setStatus] = useState<TicketStatus>('open');
  const [urgency, setUrgency] = useState<TicketUrgency>('normal');
  const [cost, setCost] = useState('');
  const [vendor, setVendor] = useState(NO_VENDOR);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!ticket) return;
    setStatus(ticket.status);
    setUrgency(ticket.urgency);
    setCost(ticket.cost ? String(ticket.cost) : '');
    setVendor(ticket.assignedVendorId ?? NO_VENDOR);
    setNotes(ticket.notes);
  }, [ticket]);

  if (!ticket) return <Sheet open={false} />;

  const costValue = cost.trim() === '' ? 0 : Number(cost);
  const costInvalid = !Number.isFinite(costValue) || costValue < 0;
  const patch: TicketPatch = {};
  if (status !== ticket.status) patch.status = status;
  if (urgency !== ticket.urgency) patch.urgency = urgency;
  if (!costInvalid && costValue !== ticket.cost) patch.cost = costValue;
  if (vendor !== (ticket.assignedVendorId ?? NO_VENDOR)) patch.assignedVendorId = vendor === NO_VENDOR ? null : vendor;
  if (notes.trim() !== ticket.notes) patch.notes = notes.trim();
  const changed = Object.keys(patch).length > 0;
  const vendorMissing = ticket.assignedVendorId && !vendors.some((v) => v.id === ticket.assignedVendorId);

  const save = async () => {
    if (!user || !changed || costInvalid) return;
    setSaving(true);
    try {
      const result = await changeTicket(await user.getIdToken(), ticket.id, patch);
      if (!result.ok) {
        toast({ variant: 'destructive', title: 'Not saved', description: result.message });
        return;
      }
      onSaved(result.value);
      toast({
        title: 'Report updated',
        description: patch.status && ticket.source === 'qr' ? 'The reporter sees the new status on their tracking link.' : undefined,
      });
    } catch {
      toast({ variant: 'destructive', title: 'Not saved', description: 'Check your connection and try again.' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const result = await removeTicket(await user.getIdToken(), ticket.id);
      if (!result.ok) {
        toast({ variant: 'destructive', title: 'Not deleted', description: result.message });
        return;
      }
      onDeleted(ticket.id);
      toast({ title: 'Report deleted' });
    } catch {
      toast({ variant: 'destructive', title: 'Not deleted', description: 'Check your connection and try again.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-full flex-col p-0 sm:max-w-lg">
        <SheetHeader className="border-b p-6 text-left">
          <div className="flex flex-wrap items-center gap-2">
            {ticket.urgency === 'emergency' && <Badge variant="destructive">Emergency</Badge>}
            <span className="text-xs text-muted-foreground">{ticket.kind === 'complaint' ? 'Complaint' : 'Maintenance'}</span>
            {ticket.reference && <span className="font-mono text-xs text-muted-foreground">{ticket.reference}</span>}
          </div>
          <SheetTitle>{ticket.category || 'Report'}</SheetTitle>
          <SheetDescription>{[ticket.propertyName, ticket.unit].filter(Boolean).join(' · ') || 'No property'}</SheetDescription>
        </SheetHeader>

        <ScrollArea className="flex-1">
          <div className="space-y-6 p-6">
            <section className="space-y-2">
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{ticket.description}</p>
              <p className="text-xs text-muted-foreground">Received {when(ticket.createdAt)}</p>
              {ticket.repeatOf && (
                <p className="rounded-lg bg-muted p-3 text-xs">The same phone sent another report for this property earlier the same day.</p>
              )}
            </section>

            {ticket.source === 'qr' && (
              <section className="space-y-2 rounded-xl border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{ticket.reporterName}</p>
                  <VerifiedBadge verified={ticket.verified} />
                </div>
                {ticket.reporterPhone && (
                  <a href={`tel:${ticket.reporterPhone}`} className="inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-2 hover:underline">
                    <Phone className="h-4 w-4" />
                    {displayPhone(ticket.reporterPhone)}
                  </a>
                )}
                <p className="text-xs text-muted-foreground">
                  {ticket.verified
                    ? 'This phone number belongs to a tenant at this property. Anyone who knows the number could use it, so confirm before acting on anything sensitive.'
                    : 'This phone number does not match a tenant at this property. Anyone can scan a printed code, so check who sent it.'}
                </p>
                {ticket.tenantId && (
                  <Button asChild variant="link" className="h-auto p-0 text-sm">
                    <Link href={`/tenants/${ticket.tenantId}`}>Open tenant</Link>
                  </Button>
                )}
              </section>
            )}

            <section className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="ticket-status">Status</Label>
                <Select value={status} onValueChange={(v) => setStatus(v as TicketStatus)}>
                  <SelectTrigger id="ticket-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TICKET_STATUSES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {TICKET_STATUS_LABELS[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="ticket-urgency">Urgency</Label>
                <Select value={urgency} onValueChange={(v) => setUrgency(v as TicketUrgency)}>
                  <SelectTrigger id="ticket-urgency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TICKET_URGENCIES.map((u) => (
                      <SelectItem key={u.value} value={u.value}>
                        {u.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="ticket-cost">Cost (ZMW)</Label>
                <Input id="ticket-cost" type="number" inputMode="decimal" min={0} step="0.01" placeholder="0" value={cost}
                  aria-invalid={costInvalid} onChange={(e) => setCost(e.target.value)} />
                {costInvalid && <p className="text-xs text-destructive">Enter an amount of 0 or more.</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="ticket-vendor">Vendor</Label>
                <Select value={vendor} onValueChange={setVendor} disabled={vendors.length === 0 && !ticket.assignedVendorId}>
                  <SelectTrigger id="ticket-vendor">
                    <SelectValue placeholder="No vendor" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_VENDOR}>No vendor</SelectItem>
                    {vendorMissing && <SelectItem value={ticket.assignedVendorId!}>Removed vendor</SelectItem>}
                    {vendors.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.name}
                        {v.category ? ` · ${v.category}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {vendors.length === 0 && <p className="text-xs text-muted-foreground">You have no vendors saved yet.</p>}
              </div>
            </section>

            <section className="space-y-2">
              <Label htmlFor="ticket-notes">Your notes</Label>
              <Textarea id="ticket-notes" rows={4} maxLength={QR_LIMITS.notes} value={notes} onChange={(e) => setNotes(e.target.value)}
                placeholder="Only you see these." />
            </section>
          </div>
        </ScrollArea>

        <div className="flex items-center gap-2 border-t p-4">
          <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)} disabled={saving}>
            <Trash2 className="mr-2 h-4 w-4" />
            Delete
          </Button>
          <Button className="ml-auto" onClick={() => void save()} disabled={!changed || costInvalid || saving}>
            <SavingSpinner show={saving} />
            Save changes
          </Button>
        </div>
      </SheetContent>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this report?</AlertDialogTitle>
            <AlertDialogDescription>
              It is removed from Assetta for good, and the reporter&apos;s tracking link stops working. Keep reports you may need as a record of repairs.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive hover:bg-destructive/90" onClick={() => void remove()}>
              Delete report
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}
