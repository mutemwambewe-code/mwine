'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { collection, limit, orderBy, query } from 'firebase/firestore';
import { ExternalLink, Loader2 } from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import {
  connectSmartInvoice,
  creditSmartInvoice,
  getSmartInvoiceStatus,
  issueSmartInvoice,
  type SmartInvoiceStatus,
  type ZraActionResult,
} from '@/app/actions/zra';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { formatKwacha } from '@/lib/pricing';
import type { Invoice } from '@/lib/types';

const RECENT_INVOICES = 25;

export function SmartInvoicePanel() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const [status, setStatus] = useState<SmartInvoiceStatus | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [busyInvoice, setBusyInvoice] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [device, setDevice] = useState({ tpin: '', branchId: '000', deviceSerial: '' });

  // Only the invoices shown are read, not the account's whole invoice history.
  const recentInvoicesQuery = useMemoFirebase(
    () =>
      firestore && user
        ? query(collection(firestore, 'users', user.uid, 'invoices'), orderBy('issueDate', 'desc'), limit(RECENT_INVOICES))
        : null,
    [firestore, user]
  );
  const { data: invoices } = useCollection<Invoice>(recentInvoicesQuery);

  const recentInvoices = useMemo(() => invoices ?? [], [invoices]);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      setStatus(await getSmartInvoiceStatus(await user.getIdToken()));
    } catch (error) {
      console.error('[SmartInvoice] Could not load status:', error);
    } finally {
      setIsLoaded(true);
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  function report(result: ZraActionResult) {
    toast({
      variant: result.success ? 'default' : 'destructive',
      title: result.success ? 'Smart Invoice' : 'Smart Invoice error',
      description: result.message,
    });
  }

  async function connect() {
    if (!user) return;
    setIsConnecting(true);
    report(await connectSmartInvoice(await user.getIdToken(), device));
    await refresh();
    setIsConnecting(false);
  }

  async function issue(invoiceId: string) {
    if (!user) return;
    setBusyInvoice(invoiceId);
    report(await issueSmartInvoice(await user.getIdToken(), invoiceId));
    await refresh();
    setBusyInvoice(null);
  }

  async function credit(invoiceId: string) {
    if (!user) return;
    const reason = window.prompt('Why are you reversing this invoice?');
    if (!reason?.trim()) return;

    setBusyInvoice(invoiceId);
    report(await creditSmartInvoice(await user.getIdToken(), invoiceId, reason));
    await refresh();
    setBusyInvoice(null);
  }

  if (!isLoaded) return <p className="text-sm text-muted-foreground">Loading Smart Invoice...</p>;

  if (!status?.configured) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>ZRA Smart Invoice</CardTitle>
          <CardDescription>
            Issue fiscal invoices for your rent directly from Assetta. This connection is being prepared with ZRA and is not
            available yet. Until then, issue your invoices from ZRA&apos;s Smart Invoice app or portal.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>ZRA Smart Invoice</CardTitle>
        <CardDescription>
          {status.connection
            ? `Connected as ${status.connection.taxpayerName || status.connection.tpin}, device ${status.connection.sdcId}. Issued invoices cannot be deleted, only reversed with a credit note.`
            : 'Enter the details ZRA gave you for your VSDC device. You can find them under Device Management on the Smart Invoice portal.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!status.connection ? (
          <div className="grid max-w-2xl gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="device-tpin">TPIN</Label>
              <Input
                id="device-tpin"
                inputMode="numeric"
                maxLength={10}
                value={device.tpin}
                onChange={(event) => setDevice({ ...device, tpin: event.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="device-branch">Branch ID</Label>
              <Input
                id="device-branch"
                inputMode="numeric"
                maxLength={3}
                value={device.branchId}
                onChange={(event) => setDevice({ ...device, branchId: event.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="device-serial">Device serial</Label>
              <Input
                id="device-serial"
                value={device.deviceSerial}
                onChange={(event) => setDevice({ ...device, deviceSerial: event.target.value })}
              />
            </div>
            <div className="sm:col-span-3">
              <Button disabled={isConnecting} onClick={connect}>
                {isConnecting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Connect device
              </Button>
            </div>
          </div>
        ) : recentInvoices.length === 0 ? (
          <p className="text-sm text-muted-foreground">Invoices you create in Communication will appear here.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Tenant</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Smart Invoice</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentInvoices.map((invoice) => {
                  const record = status.invoices[invoice.id];
                  const issued = record?.status === 'issued';
                  const credited = record?.status === 'credited';
                  const isBusy = busyInvoice === invoice.id;

                  return (
                    <TableRow key={invoice.id}>
                      <TableCell>{format(new Date(invoice.issueDate), 'd MMM yyyy')}</TableCell>
                      <TableCell>{invoice.tenantName}</TableCell>
                      <TableCell className="text-right">{formatKwacha(record?.totalAmount ?? invoice.totalAmount)}</TableCell>
                      <TableCell>
                        {record?.receipt ? (
                          <div className="space-y-1">
                            <Badge variant={credited ? 'secondary' : 'success'}>
                              {credited ? 'Credited' : `No. ${record.receipt.rcptNo}`}
                            </Badge>
                            <a
                              href={record.receipt.qrCodeUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-1 text-xs text-primary hover:underline"
                            >
                              Verify at ZRA
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        ) : record?.status === 'failed' ? (
                          <Badge variant="destructive">Failed</Badge>
                        ) : (
                          <span className="text-sm text-muted-foreground">Not issued</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {issued ? (
                          <Button variant="ghost" size="sm" disabled={isBusy} onClick={() => credit(invoice.id)}>
                            Credit note
                          </Button>
                        ) : (
                          !credited && (
                            <Button variant="outline" size="sm" disabled={isBusy} onClick={() => issue(invoice.id)}>
                              {isBusy && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
                              Issue
                            </Button>
                          )
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
