'use client';

import { useState } from 'react';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { Download, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useFirestore, useUser } from '@/firebase';
import { useSubscription } from '@/hooks/use-subscription';
import { useToast } from '@/hooks/use-toast';
import { authHeaders } from '@/lib/auth-headers';
import { formatDocDate } from '@/lib/documents/format';
import { COMPANY } from '@/lib/legal/company';
import { requestAccountDeletion } from '@/app/actions/legal';

/** Everything an account keeps under users/{uid}, for the download. */
const ACCOUNT_COLLECTIONS = [
  'properties',
  'tenants',
  'invoices',
  'messagelogs',
  'templates',
  'utilitybills',
  'leases',
  'maintenance_tickets',
  'tenant_applications',
  'vendors',
  'tax_returns',
  'payments',
  'subscriptions',
];

/**
 * The account holder's data rights in one place: a full download in a
 * machine-readable format (Data Protection Act, ss58 and 65), and a request to
 * delete the account (s60).
 */
export function YourDataSettings() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { userProfile } = useSubscription();
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [requested, setRequested] = useState(false);

  const deletionRequestedAt = userProfile?.deletion_requested_at;
  const consent = userProfile?.legal_consent;

  const download = async () => {
    if (!user || !firestore) return;
    setExporting(true);
    try {
      const profile = await getDoc(doc(firestore, 'users', user.uid));
      const data: Record<string, unknown> = {
        exportedAt: new Date().toISOString(),
        format: 'Assetta data export, version 1',
        account: { uid: user.uid, email: user.email, ...profile.data() },
      };
      for (const name of ACCOUNT_COLLECTIONS) {
        try {
          const snapshot = await getDocs(collection(firestore, 'users', user.uid, name));
          data[name] = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        } catch {
          data[name] = { error: 'This part could not be read. Try again, or ask us for it.' };
        }
      }
      try {
        const response = await fetch('/api/billing/summary', { headers: await authHeaders(user) });
        if (response.ok) data.billing = await response.json();
      } catch {
        // The plan summary is a convenience; the export is complete without it.
      }

      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `assetta-data-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast({ variant: 'destructive', title: 'Download failed', description: 'Check your connection and try again.' });
    } finally {
      setExporting(false);
    }
  };

  const requestDeletion = async () => {
    if (!user) return;
    setDeleting(true);
    const result = await requestAccountDeletion(await user.getIdToken(), confirmText.trim()).catch(() => ({
      ok: false as const,
      message: 'Check your connection and try again.',
    }));
    setDeleting(false);
    if (result.ok) {
      setRequested(true);
      toast({ title: 'Deletion requested', description: 'We have emailed you a confirmation.' });
    } else {
      toast({ variant: 'destructive', title: 'Request not sent', description: result.message });
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Download className="h-5 w-5 text-primary" /> Download your data
          </CardTitle>
          <CardDescription>
            A copy of everything in your account, including your properties, tenants, invoices and messages, as a file you can
            keep or move to another service.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={download} disabled={exporting} className="rounded-xl">
            {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
            {exporting ? 'Preparing your file' : 'Download my data'}
          </Button>
        </CardContent>
      </Card>

      <Card className="rounded-2xl border-destructive/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Trash2 className="h-5 w-5 text-destructive" /> Delete your account
          </CardTitle>
          <CardDescription>
            We delete your account and its data within 30 days of your request, keeping only what a law requires, such as
            records of your payments for tax. Download your data first if you want a copy.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {deletionRequestedAt || requested ? (
            <p className="rounded-xl bg-muted p-4 text-sm">
              Deletion requested{deletionRequestedAt ? ` on ${formatDocDate(deletionRequestedAt)}` : ''}. We will email you when it
              is done. To cancel, reply to our confirmation email.
            </p>
          ) : (
            <AlertDialog onOpenChange={() => setConfirmText('')}>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="rounded-xl border-destructive/40 text-destructive hover:bg-destructive/10">
                  Request deletion
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete your Assetta account?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Your properties, tenants, invoices, messages and settings will be erased within 30 days, and cannot be
                    recovered. Type DELETE to confirm.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <Input value={confirmText} onChange={(event) => setConfirmText(event.target.value)} placeholder="DELETE" autoComplete="off" />
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep my account</AlertDialogCancel>
                  <Button variant="destructive" disabled={confirmText.trim() !== 'DELETE' || deleting} onClick={requestDeletion}>
                    {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Delete my account
                  </Button>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-2xl lg:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ShieldCheck className="h-5 w-5 text-primary" /> Your consent and rights
          </CardTitle>
          <CardDescription>
            {consent
              ? `You accepted the Terms of Service and Privacy Policy on ${formatDocDate(consent.acceptedAt)}.`
              : 'You have not yet accepted the current Terms of Service and Privacy Policy.'}{' '}
            To withdraw your consent, delete your account above or write to {COMPANY.email}. You can also ask us to correct
            your details or restrict how we use them, and complain to the Data Protection Commissioner.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-4 text-sm">
          <a href="/terms" target="_blank" rel="noopener" className="font-semibold text-primary underline">
            Terms of Service
          </a>
          <a href="/privacy" target="_blank" rel="noopener" className="font-semibold text-primary underline">
            Privacy Policy
          </a>
        </CardContent>
      </Card>
    </div>
  );
}
