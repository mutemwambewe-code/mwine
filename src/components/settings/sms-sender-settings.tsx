'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, Loader2, Lock, MessageSquare, ShieldAlert } from 'lucide-react';
import { getSmsSenderSettings, submitSenderIdRequest } from '@/app/actions/sms-sender-id';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { MAX_SENDER_ID_LENGTH, type SenderIdRequestRecord } from '@/lib/sms-sender-id';

const STATUS_BADGE: Record<SenderIdRequestRecord['status'], { label: string; variant: 'secondary' | 'outline' | 'default' | 'destructive' }> = {
  submitted: { label: 'Submitted', variant: 'secondary' },
  in_review: { label: 'In carrier review', variant: 'outline' },
  approved: { label: 'Approved & active', variant: 'default' },
  declined: { label: 'Declined', variant: 'destructive' },
};

export function SmsSenderSettings() {
  const { user } = useUser();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [canRequest, setCanRequest] = useState(false);
  const [activeSenderId, setActiveSenderId] = useState('PropBot');
  const [existing, setExisting] = useState<SenderIdRequestRecord | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);

  const [requestedName, setRequestedName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [pacraNumber, setPacraNumber] = useState('');
  const [justification, setJustification] = useState('');
  const [confirmedDocs, setConfirmedDocs] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await getSmsSenderSettings(await user.getIdToken());
        if (!cancelled && res.ok) {
          setCanRequest(res.canRequest);
          setActiveSenderId(res.activeSenderId);
          setExisting(res.request);
          setQueuedCount(res.queuedCount);
          if (res.request) {
            setRequestedName(res.request.requestedName);
            setBusinessName(res.request.businessName);
            setPacraNumber(res.request.pacraNumber);
            setJustification(res.request.justification);
            setConfirmedDocs(res.request.documentConfirmation);
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user || submitting) return;
    setSubmitting(true);
    try {
      const res = await submitSenderIdRequest(await user.getIdToken(), {
        requestedName,
        businessName,
        pacraNumber,
        justification,
        documentConfirmation: confirmedDocs,
      });
      if (!res.ok) throw new Error(res.message);
      if (res.request) setExisting(res.request);
      toast({ title: 'Sender ID request submitted', description: res.message });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Request not sent', description: err?.message || 'Try again.' });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-primary" /> Custom SMS Sender Name
            </CardTitle>
            <CardDescription>
              Messages currently send as <strong>{activeSenderId}</strong>. Register your own sender name so tenants see
              your business name on MTN, Airtel and Zamtel.
            </CardDescription>
          </div>
          {existing && (
            <Badge variant={STATUS_BADGE[existing.status].variant}>{STATUS_BADGE[existing.status].label}</Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {queuedCount > 0 && (
          <div className="flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
            <Clock className="h-4 w-4 shrink-0" />
            <span>
              <strong>{queuedCount} SMS queued</strong> during a temporary provider outage — Mwine will retry delivery
              automatically.
            </span>
          </div>
        )}

        <div className="rounded-xl border border-border bg-muted/30 p-4 text-xs leading-relaxed text-muted-foreground space-y-1.5">
          <p className="font-semibold text-foreground">How Zambian carrier registration works</p>
          <p>
            • MTN, Airtel and Zamtel each review alphanumeric sender IDs independently (typically 1–2 weeks).
          </p>
          <p>
            • Carriers require your PACRA registration certificate and an authorised request letter on stamped company
            letterhead. Our team coordinates the submission with Africa&apos;s Talking after you request below.
          </p>
          <p>
            • Until approved—or if a carrier rejects an unregistered name—messages fall back to{' '}
            <strong>{activeSenderId}</strong> automatically so delivery never fails.
          </p>
        </div>

        {!canRequest ? (
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 p-4 sm:flex-row sm:items-center">
            <Lock className="h-5 w-5 shrink-0 text-primary" />
            <p className="flex-1 text-sm text-muted-foreground">
              Custom SMS sender names are available on <strong>Mwine Pro</strong> and <strong>Portfolio</strong> plans.
            </p>
            <Button asChild size="sm">
              <Link href="/billing">Grow your plan</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            {existing?.status === 'declined' && existing.declineReason && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Declined: {existing.declineReason}</span>
              </div>
            )}
            {existing?.status === 'approved' && existing.approvedSenderId && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Your sender name <strong>{existing.approvedSenderId}</strong> is approved and active on outgoing SMS.
                </span>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="sender-id-name">Desired sender name (3–11 chars)</Label>
                <Input
                  id="sender-id-name"
                  value={requestedName}
                  maxLength={MAX_SENDER_ID_LENGTH}
                  onChange={(e) => setRequestedName(e.target.value)}
                  placeholder="e.g. KabweEst"
                  className="mt-1.5 font-mono"
                  required
                />
              </div>
              <div>
                <Label htmlFor="sender-biz-name">Registered business name</Label>
                <Input
                  id="sender-biz-name"
                  value={businessName}
                  maxLength={120}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Kabwe Estates Limited"
                  className="mt-1.5"
                  required
                />
              </div>
              <div>
                <Label htmlFor="sender-pacra">PACRA number</Label>
                <Input
                  id="sender-pacra"
                  value={pacraNumber}
                  maxLength={60}
                  onChange={(e) => setPacraNumber(e.target.value)}
                  placeholder="e.g. 120240012345"
                  className="mt-1.5"
                  required
                />
              </div>
            </div>

            <div>
              <Label htmlFor="sender-justification">Link between your business and this sender name</Label>
              <Textarea
                id="sender-justification"
                rows={2}
                maxLength={600}
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                placeholder="Briefly describe your rental business and how tenants recognise this name..."
                className="mt-1.5"
                required
              />
            </div>

            <div className="flex items-start gap-2.5">
              <Checkbox
                id="sender-doc-confirm"
                checked={confirmedDocs}
                onCheckedChange={(checked) => setConfirmedDocs(Boolean(checked))}
              />
              <Label htmlFor="sender-doc-confirm" className="text-xs leading-relaxed text-muted-foreground font-normal cursor-pointer">
                I confirm I have our PACRA registration certificate and signed company letterhead ready to send when the
                Mwine team replies to complete carrier registration.
              </Label>
            </div>

            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {existing ? 'Update sender ID request' : 'Request custom sender name'}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
