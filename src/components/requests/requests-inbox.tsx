'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { format, formatDistanceToNow } from 'date-fns';
import { AlertTriangle, Inbox, QrCode, RefreshCw } from 'lucide-react';
import { getInbox } from '@/app/actions/requests';
import { useProperties } from '@/components/properties/property-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useUser } from '@/firebase';
import { APPLICATION_STATUS_LABELS, TICKET_STATUS_LABELS, TICKET_URGENCIES } from '@/lib/qr/shared';
import { filterItems, sortTickets, type Inbox as InboxData, type InboxApplication, type InboxTicket } from '@/lib/requests/shared';
import { cn } from '@/lib/utils';
import { ApplicationSheet } from './application-sheet';
import { TicketSheet } from './ticket-sheet';
import { APPLICATION_STATUS_STYLES, TICKET_STATUS_STYLES, VerifiedBadge } from './parts';
import { setRequestCounts } from './use-request-counts';

type Tab = 'reports' | 'applications';

const URGENCY_LABEL = Object.fromEntries(TICKET_URGENCIES.map((u) => [u.value, u.label])) as Record<string, string>;

function ago(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : `${formatDistanceToNow(date)} ago`;
}

export function RequestsInbox() {
  const { user } = useUser();
  const { properties } = useProperties();
  const [inbox, setInbox] = useState<InboxData | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [tab, setTab] = useState<Tab>('reports');
  const [propertyId, setPropertyId] = useState('all');
  const [status, setStatus] = useState('active');
  const [selected, setSelected] = useState<{ type: Tab; id: string } | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setState((current) => (current === 'ready' ? current : 'loading'));
    try {
      const result = await getInbox(await user.getIdToken());
      if (!result.ok) throw new Error(result.message);
      setInbox(result.value);
      setState('ready');
    } catch {
      setState('error');
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keep the navigation badge in step with what is on screen.
  useEffect(() => {
    if (!inbox) return;
    setRequestCounts({
      applications: inbox.applications.filter((a) => a.status === 'new').length,
      tickets: inbox.tickets.filter((t) => t.status === 'open').length,
    });
  }, [inbox]);

  // Properties that still exist, plus names kept on requests for deleted ones.
  const propertyOptions = useMemo(() => {
    const names = new Map(properties.map((p) => [p.id, p.name]));
    for (const item of [...(inbox?.applications ?? []), ...(inbox?.tickets ?? [])]) {
      if (item.propertyId && !names.has(item.propertyId)) names.set(item.propertyId, `${item.propertyName || 'Deleted property'} (deleted)`);
    }
    return [...names.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [properties, inbox]);

  const switchTab = (next: string) => {
    setTab(next as Tab);
    setStatus('active');
  };

  const tickets = useMemo(() => {
    if (!inbox) return [];
    const byStatus = status === 'active' ? inbox.tickets.filter((t) => t.status !== 'resolved') : inbox.tickets;
    return sortTickets(filterItems(byStatus, { propertyId, status: status === 'active' ? 'all' : status }));
  }, [inbox, propertyId, status]);

  const applications = useMemo(() => {
    if (!inbox) return [];
    const byStatus = status === 'active' ? inbox.applications.filter((a) => a.status === 'new' || a.status === 'contacted') : inbox.applications;
    return filterItems(byStatus, { propertyId, status: status === 'active' ? 'all' : status });
  }, [inbox, propertyId, status]);

  const replaceTicket = (ticket: InboxTicket) =>
    setInbox((current) => current && { ...current, tickets: current.tickets.map((t) => (t.id === ticket.id ? ticket : t)) });
  const replaceApplication = (application: InboxApplication) =>
    setInbox((current) => current && { ...current, applications: current.applications.map((a) => (a.id === application.id ? application : a)) });
  const removeItem = (type: Tab, id: string) => {
    setSelected(null);
    setInbox(
      (current) =>
        current &&
        (type === 'reports'
          ? { ...current, tickets: current.tickets.filter((t) => t.id !== id) }
          : { ...current, applications: current.applications.filter((a) => a.id !== id) })
    );
  };

  const selectedTicket = selected?.type === 'reports' ? inbox?.tickets.find((t) => t.id === selected.id) : undefined;
  const selectedApplication = selected?.type === 'applications' ? inbox?.applications.find((a) => a.id === selected.id) : undefined;
  const openTickets = inbox?.tickets.filter((t) => t.status === 'open').length ?? 0;
  const newApplications = inbox?.applications.filter((a) => a.status === 'new').length ?? 0;
  const statusLabels = tab === 'reports' ? TICKET_STATUS_LABELS : APPLICATION_STATUS_LABELS;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Requests</h1>
          <p className="text-sm text-muted-foreground">Repairs, complaints and rental applications sent through your QR codes.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={state === 'loading'} className="self-start sm:self-auto">
          <RefreshCw className={cn('mr-2 h-4 w-4', state === 'loading' && 'animate-spin')} />
          Refresh
        </Button>
      </div>

      <Tabs value={tab} onValueChange={switchTab}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <TabsList className="self-start">
            <TabsTrigger value="reports" className="gap-2">
              Reports
              {openTickets > 0 && <CountChip value={openTickets} />}
            </TabsTrigger>
            <TabsTrigger value="applications" className="gap-2">
              Applications
              {newApplications > 0 && <CountChip value={newApplications} />}
            </TabsTrigger>
          </TabsList>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Select value={propertyId} onValueChange={setPropertyId}>
              <SelectTrigger className="sm:w-56" aria-label="Property">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All properties</SelectItem>
                {propertyOptions.map(([id, name]) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="sm:w-44" aria-label="Status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">{tab === 'reports' ? 'Not resolved' : 'Waiting on you'}</SelectItem>
                <SelectItem value="all">Everything</SelectItem>
                {Object.entries(statusLabels).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {state === 'loading' && !inbox && (
          <div className="mt-4 space-y-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
        )}

        {state === 'error' && !inbox && (
          <Card className="mt-4">
            <CardContent className="flex flex-col items-start gap-3 p-6 sm:flex-row sm:items-center">
              <p className="flex-1 text-sm text-muted-foreground">We could not load your requests.</p>
              <Button variant="outline" onClick={() => void load()}>
                Try again
              </Button>
            </CardContent>
          </Card>
        )}

        {inbox && (
          <>
            <TabsContent value="reports" className="mt-4 space-y-3">
              {tickets.length === 0 ? (
                <EmptyState hasAny={inbox.tickets.length > 0} kind="reports" />
              ) : (
                tickets.map((ticket) => <TicketRow key={ticket.id} ticket={ticket} onOpen={() => setSelected({ type: 'reports', id: ticket.id })} />)
              )}
            </TabsContent>
            <TabsContent value="applications" className="mt-4 space-y-3">
              {applications.length === 0 ? (
                <EmptyState hasAny={inbox.applications.length > 0} kind="applications" />
              ) : (
                applications.map((application) => (
                  <ApplicationRow key={application.id} application={application} onOpen={() => setSelected({ type: 'applications', id: application.id })} />
                ))
              )}
            </TabsContent>
          </>
        )}
      </Tabs>

      <TicketSheet
        ticket={selectedTicket ?? null}
        vendors={inbox?.vendors ?? []}
        onClose={() => setSelected(null)}
        onSaved={replaceTicket}
        onDeleted={(id) => removeItem('reports', id)}
      />
      <ApplicationSheet
        application={selectedApplication ?? null}
        onClose={() => setSelected(null)}
        onSaved={replaceApplication}
        onDeleted={(id) => removeItem('applications', id)}
      />
    </div>
  );
}

function CountChip({ value }: { value: number }) {
  return <span className="rounded-full bg-brand-orange px-1.5 text-[11px] font-bold leading-5 text-brand-navy">{value > 99 ? '99+' : value}</span>;
}

function EmptyState({ hasAny, kind }: { hasAny: boolean; kind: Tab }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-12 text-center">
      <Inbox className="h-8 w-8 text-muted-foreground" />
      {hasAny ? (
        <p className="text-sm text-muted-foreground">Nothing matches these filters.</p>
      ) : (
        <>
          <p className="font-semibold">{kind === 'reports' ? 'No reports yet' : 'No applications yet'}</p>
          <p className="max-w-md text-sm text-muted-foreground">
            {kind === 'reports'
              ? 'Put up a Report code at your property, and residents can send repairs and complaints straight here.'
              : 'Put up an Apply code at your property, and people looking for a place can apply straight here.'}
          </p>
          <Button asChild variant="outline" size="sm">
            <Link href="/properties">
              <QrCode className="mr-2 h-4 w-4" />
              Get QR codes from a property
            </Link>
          </Button>
        </>
      )}
    </div>
  );
}

function TicketRow({ ticket, onOpen }: { ticket: InboxTicket; onOpen: () => void }) {
  const place = [ticket.propertyName, ticket.unit].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'block w-full rounded-xl border bg-card p-4 text-left shadow-sm transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        ticket.urgency === 'emergency' && ticket.status !== 'resolved' && 'border-destructive/50'
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {ticket.urgency !== 'normal' && ticket.status !== 'resolved' && (
          <Badge variant={ticket.urgency === 'emergency' ? 'destructive' : 'secondary'} className="gap-1">
            {ticket.urgency === 'emergency' && <AlertTriangle className="h-3 w-3" />}
            {URGENCY_LABEL[ticket.urgency]}
          </Badge>
        )}
        <span className="font-semibold">{ticket.category || 'Report'}</span>
        <span className="text-xs text-muted-foreground">{ticket.kind === 'complaint' ? 'Complaint' : 'Maintenance'}</span>
        <span className={cn('ml-auto rounded-full px-2 py-0.5 text-xs font-semibold', TICKET_STATUS_STYLES[ticket.status])}>
          {TICKET_STATUS_LABELS[ticket.status]}
        </span>
      </div>
      {place && <p className="mt-1 text-sm text-muted-foreground">{place}</p>}
      <p className="mt-2 line-clamp-2 text-sm">{ticket.description}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {ticket.source === 'qr' && <VerifiedBadge verified={ticket.verified} />}
        {ticket.repeatOf && <Badge variant="outline">Repeat</Badge>}
        {ticket.reporterName && <span>{ticket.reporterName}</span>}
        {ticket.reference && <span className="font-mono">{ticket.reference}</span>}
        <span className="ml-auto">{ago(ticket.createdAt)}</span>
      </div>
    </button>
  );
}

function ApplicationRow({ application, onOpen }: { application: InboxApplication; onOpen: () => void }) {
  const moveInDay = new Date(`${application.moveInDate}T00:00:00`);
  const moveIn = Number.isNaN(moveInDay.getTime()) ? '' : format(moveInDay, 'd MMM yyyy');
  const wants = [application.desiredUnit, `${application.occupants} ${application.occupants === 1 ? 'person' : 'people'}`].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      onClick={onOpen}
      className="block w-full rounded-xl border bg-card p-4 text-left shadow-sm transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{application.name}</span>
        {application.waitingList && <Badge variant="secondary">Waiting list</Badge>}
        {(application.repeats ?? 0) > 0 && <Badge variant="outline">Applied {(application.repeats ?? 0) + 1} times</Badge>}
        <span className={cn('ml-auto rounded-full px-2 py-0.5 text-xs font-semibold', APPLICATION_STATUS_STYLES[application.status])}>
          {APPLICATION_STATUS_LABELS[application.status]}
        </span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{application.propertyName}</p>
      <p className="mt-2 text-sm">
        {wants}
        {moveIn && <span className="text-muted-foreground"> · from {moveIn}</span>}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="font-mono">{application.reference}</span>
        <span className="ml-auto">{ago(application.createdAt)}</span>
      </div>
    </button>
  );
}
