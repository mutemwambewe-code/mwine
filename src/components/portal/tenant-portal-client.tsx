'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  CheckCircle2,
  CreditCard,
  Download,
  Home,
  Loader2,
  LogOut,
  Receipt,
  Sparkles,
  User as UserIcon,
  Wrench,
} from 'lucide-react';
import { signOutTenantPortal, submitTenantPortalTicket } from '@/app/actions/tenant-portal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatDocDate, formatMoney } from '@/lib/documents/format';
import { saveBlob } from '@/lib/download';
import { tenantWelcomeStorageKey } from '@/lib/onboarding';
import { categoriesFor } from '@/lib/qr/shared';
import { hasRentPaymentDetails, rentPaymentBlocks } from '@/lib/rent-payment-details';
import type { PortalPaymentItem, TenantPortalView } from '@/lib/tenant-portal';
import type { TicketUrgency } from '@/lib/types';
import { cn } from '@/lib/utils';

type Tab = 'home' | 'payments' | 'pay' | 'maintenance' | 'notices' | 'profile';

const TABS: { id: Tab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'payments', label: 'History', icon: Receipt },
  { id: 'pay', label: 'Pay', icon: CreditCard },
  { id: 'maintenance', label: 'Repairs', icon: Wrench },
  { id: 'notices', label: 'Notices', icon: Bell },
  { id: 'profile', label: 'Profile', icon: UserIcon },
];

export function TenantPortalClient({ view }: { view: TenantPortalView }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('home');
  const [signingOut, setSigningOut] = useState(false);
  const [showWelcomeGuide, setShowWelcomeGuide] = useState(false);

  const welcomeKey = tenantWelcomeStorageKey(view.tenant.name, view.tenant.propertyName);

  useEffect(() => {
    try {
      const dismissed = localStorage.getItem(welcomeKey);
      if (!dismissed) setShowWelcomeGuide(true);
    } catch {
      setShowWelcomeGuide(true);
    }
  }, [welcomeKey]);

  function dismissWelcomeGuide() {
    setShowWelcomeGuide(false);
    try {
      localStorage.setItem(welcomeKey, new Date().toISOString());
    } catch {
      // Ignore storage failures
    }
  }

  // Maintenance form
  const categories = categoriesFor('maintenance');
  const [category, setCategory] = useState(categories[0] ?? 'Plumbing');
  const [urgency, setUrgency] = useState<TicketUrgency>('normal');
  const [description, setDescription] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const [ticketFeedback, setTicketFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  async function downloadReceipt(payment: PortalPaymentItem) {
    const { buildMessagePdf } = await import('@/lib/pdf/documents');
    const doc = buildMessagePdf({
      title: `Payment Receipt (${payment.reference})`,
      recipientName: view.tenant.name,
      property: `${view.tenant.propertyName} — ${view.tenant.spaceReference}`,
      senderName: view.landlord.name,
      sentAt: payment.date,
      body: [
        `Receipt reference: ${payment.reference}`,
        `Amount received: ${formatMoney(payment.amount)}`,
        `Payment date: ${formatDocDate(payment.date)}`,
        `Method: ${payment.method}`,
        `${view.tenant.unitSingular}: ${view.tenant.spaceReference} at ${view.tenant.propertyName}`,
      ].join('\n\n'),
    });
    saveBlob(doc.output('blob'), `Mwine_Receipt_${payment.reference}.pdf`);
  }

  async function onSubmitTicket(e: React.FormEvent) {
    e.preventDefault();
    if (submittingTicket) return;
    setSubmittingTicket(true);
    setTicketFeedback(null);
    try {
      const res = await submitTenantPortalTicket({ category, urgency, description });
      setTicketFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        setDescription('');
        router.refresh();
      }
    } catch {
      setTicketFeedback({ ok: false, text: 'Could not submit request. Check your connection and try again.' });
    } finally {
      setSubmittingTicket(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    await signOutTenantPortal();
    router.push('/login?mode=tenant');
  }

  const statusBadgeVariant =
    view.rentSummary.status === 'Paid'
      ? 'success'
      : view.rentSummary.status === 'Overdue'
        ? 'destructive'
        : 'warning';

  const paymentBlocks = rentPaymentBlocks(view.landlord.paymentDetails);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#B8480A]">
            {view.tenant.propertyName} · {view.tenant.spaceReference}
          </p>
          <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-brand-navy">
            Welcome, {view.tenant.name.split(' ')[0]}
          </h1>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void handleSignOut()} disabled={signingOut}>
          {signingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="mr-1.5 h-4 w-4" />}
          Sign out
        </Button>
      </div>

      {/* Navigation strip */}
      <nav aria-label="Tenant portal sections" className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                'flex flex-col items-center justify-center gap-1 rounded-xl border py-2.5 text-xs font-semibold transition-colors',
                active
                  ? 'border-brand-navy bg-brand-navy text-white'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              )}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </button>
          );
        })}
      </nav>

      {/* 1. Home */}
      {tab === 'home' && (
        <div className="space-y-4">
          {showWelcomeGuide && (
            <Card className="border-primary/25 bg-card shadow-none">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#B8480A]">
                      <Sparkles className="h-3.5 w-3.5" />
                      First-time guide
                    </p>
                    <CardTitle className="mt-1 text-lg text-brand-navy">
                      Everything for your tenancy in one place
                    </CardTitle>
                  </div>
                  <Button variant="outline" size="sm" onClick={dismissWelcomeGuide}>
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                    Got it
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="grid gap-2.5 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setTab('payments')}
                  className="rounded-lg border border-border bg-background p-3 text-left transition-colors hover:border-brand-navy"
                >
                  <p className="text-xs font-bold text-brand-navy">1. Balance &amp; PDF Receipts</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Check your due date and download official receipts whenever rent is recorded.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('pay')}
                  className="rounded-lg border border-border bg-background p-3 text-left transition-colors hover:border-brand-navy"
                >
                  <p className="text-xs font-bold text-brand-navy">2. Verified Payment Details</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    See {view.landlord.name}&apos;s official Mobile Money or Bank details before sending funds.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('maintenance')}
                  className="rounded-lg border border-border bg-background p-3 text-left transition-colors hover:border-brand-navy"
                >
                  <p className="text-xs font-bold text-brand-navy">3. Request &amp; Track Repairs</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Report plumbing, electrical, or building issues and follow their status here.
                  </p>
                </button>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardDescription className="font-semibold uppercase tracking-wider">
                  Current {view.tenant.chargeLabel}
                </CardDescription>
                <Badge variant={statusBadgeVariant as any}>{view.rentSummary.status}</Badge>
              </div>
              <CardTitle className="text-3xl font-extrabold text-brand-navy">
                {formatMoney(view.rentSummary.amountDue)}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {view.rentSummary.creditCarryover > 0 && (
                <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                  Credit carried forward: {formatMoney(view.rentSummary.creditCarryover)}
                </p>
              )}
              <div className="flex justify-between border-t border-border pt-3">
                <span className="text-muted-foreground">Next due date</span>
                <span className="font-semibold">{formatDocDate(view.rentSummary.nextDueDate)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Monthly {view.tenant.chargeLabel.toLowerCase()}</span>
                <span className="font-semibold">{formatMoney(view.tenant.monthlyCharge)}</span>
              </div>
              {view.rentSummary.latestPayment && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Latest payment</span>
                  <span className="font-semibold">
                    {formatMoney(view.rentSummary.latestPayment.amount)} on{' '}
                    {formatDocDate(view.rentSummary.latestPayment.date)}
                  </span>
                </div>
              )}
              <div className="pt-2 flex flex-wrap gap-2">
                <Button
                  className="bg-brand-orange font-bold text-brand-navy hover:bg-[#FF8A3D]"
                  onClick={() => setTab('pay')}
                >
                  How to pay {view.tenant.chargeLabel.toLowerCase()}
                </Button>
                <Button variant="outline" onClick={() => setTab('maintenance')}>
                  Report a repair
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 2. Payment History */}
      {tab === 'payments' && (
        <Card>
          <CardHeader>
            <CardTitle>Payment History</CardTitle>
            <CardDescription>Every payment recorded on your {view.tenant.unitSingular.toLowerCase()}, with downloadable receipts.</CardDescription>
          </CardHeader>
          <CardContent>
            {view.payments.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No payments recorded yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {view.payments.map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-bold text-brand-navy">{formatMoney(payment.amount)}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDocDate(payment.date)} · {payment.method} · {payment.reference}
                      </p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => downloadReceipt(payment)}>
                      <Download className="mr-1.5 h-3.5 w-3.5" />
                      Receipt
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {/* 3. Pay Rent */}
      {tab === 'pay' && (
        <Card>
          <CardHeader>
            <CardTitle>Pay {view.tenant.chargeLabel}</CardTitle>
            <CardDescription>
              Amount currently due: <strong>{formatMoney(view.rentSummary.amountDue)}</strong>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {/* Hidden until Lenco tenant rent collection is switched on */}
            {view.onlinePayEnabled && (
              <Button className="w-full bg-brand-orange font-bold text-brand-navy hover:bg-[#FF8A3D]">
                Pay with Mobile Money (MTN / Airtel / Zamtel)
              </Button>
            )}

            {hasRentPaymentDetails(view.landlord.paymentDetails) ? (
              <div className="space-y-4 rounded-xl border border-border bg-muted/30 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Pay {view.landlord.name} directly
                </p>
                {paymentBlocks.map((block) => (
                  <div key={block.title} className="space-y-1">
                    <p className="font-bold text-brand-navy">{block.title}</p>
                    {block.rows.map((row) => (
                      <div key={row.label} className="flex justify-between gap-3 text-sm">
                        <span className="text-muted-foreground">{row.label}</span>
                        <span className="font-semibold">{row.value}</span>
                      </div>
                    ))}
                  </div>
                ))}
                {view.landlord.paymentDetails.instructions && (
                  <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                    {view.landlord.paymentDetails.instructions}
                  </p>
                )}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed p-4 text-muted-foreground">
                Contact <strong>{view.landlord.name}</strong>
                {view.landlord.phone ? ` (${view.landlord.phone})` : ''} for direct payment details.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* 4. Maintenance Requests */}
      {tab === 'maintenance' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Log a Maintenance Request</CardTitle>
              <CardDescription>
                For {view.tenant.spaceReference} at {view.tenant.propertyName}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={onSubmitTicket} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="portal-cat">Category</Label>
                    <select
                      id="portal-cat"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="mt-1.5 h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                    >
                      {categories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="portal-urg">Urgency</Label>
                    <select
                      id="portal-urg"
                      value={urgency}
                      onChange={(e) => setUrgency(e.target.value as TicketUrgency)}
                      className="mt-1.5 h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                    >
                      <option value="normal">Normal</option>
                      <option value="high">Urgent</option>
                      <option value="emergency">Emergency</option>
                    </select>
                  </div>
                </div>
                <div>
                  <Label htmlFor="portal-desc">What needs fixing?</Label>
                  <Textarea
                    id="portal-desc"
                    rows={3}
                    maxLength={800}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe the problem clearly..."
                    className="mt-1.5"
                    required
                  />
                </div>
                {ticketFeedback && (
                  <p className={cn('text-xs font-medium', ticketFeedback.ok ? 'text-emerald-700' : 'text-destructive')}>
                    {ticketFeedback.text}
                  </p>
                )}
                <Button type="submit" disabled={submittingTicket}>
                  {submittingTicket && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Send request
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Your Requests</CardTitle>
            </CardHeader>
            <CardContent>
              {view.tickets.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">No maintenance requests logged yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {view.tickets.map((t) => (
                    <li key={t.id} className="space-y-1 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold">{t.category}</p>
                        <Badge variant="outline" className="capitalize">
                          {t.status.replace('_', ' ')}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{t.description}</p>
                      <p className="text-[11px] text-muted-foreground">Reported {formatDocDate(t.createdAt)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* 5. Notices */}
      {tab === 'notices' && (
        <Card>
          <CardHeader>
            <CardTitle>Notices &amp; Reminders</CardTitle>
            <CardDescription>Messages sent to you by {view.landlord.name}.</CardDescription>
          </CardHeader>
          <CardContent>
            {view.notices.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No notices sent yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {view.notices.map((notice) => (
                  <li key={notice.id} className="space-y-1 py-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{formatDocDate(notice.date)}</span>
                      <Badge variant="secondary" className="text-[10px]">
                        {notice.method}
                      </Badge>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{notice.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {/* 6. Profile */}
      {tab === 'profile' && (
        <Card>
          <CardHeader>
            <CardTitle>Your Profile</CardTitle>
            <CardDescription>
              Only your own details and {view.tenant.unitSingular.toLowerCase()} are visible here. To update a phone
              number or lease date, contact {view.landlord.name}.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border text-sm">
            {[
              ['Name', view.tenant.name],
              ['Phone', view.tenant.phone],
              ...(view.tenant.email ? [['Email', view.tenant.email]] : []),
              ['Property', view.tenant.propertyName],
              [view.tenant.unitSingular, view.tenant.spaceReference],
              ['Lease period', `${formatDocDate(view.tenant.leaseStartDate)} to ${formatDocDate(view.tenant.leaseEndDate)}`],
              ['Managed by', [view.landlord.name, view.landlord.phone, view.landlord.email].filter(Boolean).join(' · ')],
            ].map(([label, val]) => (
              <div key={label} className="flex justify-between gap-4 py-3">
                <span className="text-muted-foreground">{label}</span>
                <span className="text-right font-semibold">{val}</span>
              </div>
            ))}
            <div className="pt-3">
              <button
                type="button"
                onClick={() => {
                  setShowWelcomeGuide(true);
                  setTab('home');
                }}
                className="text-xs font-semibold text-[#B8480A] hover:underline"
              >
                Replay Tenant Portal quick guide →
              </button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
