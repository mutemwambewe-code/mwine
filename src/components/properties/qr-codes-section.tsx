'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';
import { Check, Copy, FileDown, ImageDown, Link2, Loader2, Lock, MoreHorizontal, Power, QrCode, RefreshCw, Share2 } from 'lucide-react';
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
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { EmergencyContactSetting } from '@/components/properties/emergency-contact-setting';
import { createQrCode, getQrCodes, replaceQrCode, turnOffCode } from '@/app/actions/qr-codes';
import { formatDocDate } from '@/lib/documents/format';
import { saveBlob } from '@/lib/download';
import { typedUrl } from '@/lib/qr/links';
import { darkRuns, pngModulePixels, qrFileName, qrMatrix, qrPath, qrSvg } from '@/lib/qr/render';
import { QR_TYPES, QR_TYPE_COPY } from '@/lib/qr/shared';
import { propertyUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { ManagerQrCode, ManagerQrCodes } from '@/lib/qr/codes';
import type { Property, QrCodeType } from '@/lib/types';

type Change = 'create' | 'replace' | 'turn-off';
type Busy = { type: QrCodeType; task: Change | 'poster' | 'png' | 'svg' | 'share' } | null;

const CHANGES = { create: createQrCode, replace: replaceQrCode, 'turn-off': turnOffCode } as const;

const CHANGE_TOASTS: Record<Change, { title: string; description: string }> = {
  create: { title: 'Code ready', description: 'Download the poster and put it up where people will see it.' },
  replace: { title: 'New code ready', description: 'The old code has stopped working. Print the new poster to replace it.' },
  'turn-off': { title: 'Code turned off', description: 'Anyone who scans it now sees that it is no longer active.' },
};

const CHIP_STYLES: Record<QrCodeType, string> = {
  apply: 'bg-primary text-primary-foreground',
  report: 'bg-brand-orange text-brand-navy',
};

type QrFormat = 'poster' | 'png' | 'svg';

async function pngBlob(code: ManagerQrCode): Promise<Blob> {
  const matrix = qrMatrix(code.url);
  const px = pngModulePixels(matrix);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = matrix.size * px;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000000';
  for (const run of darkRuns(matrix)) context.fillRect(run.x * px, run.y * px, run.length * px, px);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG failed');
  return blob;
}

/** The code as a poster, PNG or SVG file, named for the property. */
async function qrFile(code: ManagerQrCode, property: Property, format: QrFormat): Promise<File> {
  const name = qrFileName(code.type, property.name, format);
  if (format === 'png') return new File([await pngBlob(code)], name, { type: 'image/png' });
  if (format === 'svg') {
    const svg = qrSvg(qrMatrix(code.url), `${QR_TYPE_COPY[code.type].posterTitle}: ${property.name}`);
    return new File([svg], name, { type: 'image/svg+xml' });
  }
  // jsPDF loads only when a poster is asked for.
  const { buildQrPosterPdf } = await import('@/lib/qr/poster');
  const doc = buildQrPosterPdf({ type: code.type, url: code.url, propertyName: property.name, propertyLocation: property.location });
  return new File([doc.output('blob')], name, { type: 'application/pdf' });
}

/** What goes with a shared code: the action, the place, and the link to type in. */
function shareText(code: ManagerQrCode, property: Property): string {
  return `${QR_TYPE_COPY[code.type].posterTitle} at ${property.name}. Or open ${code.url}`;
}

export type ShareOutcome = 'shared' | 'cancelled' | 'downloaded-and-copied' | 'downloaded';

/**
 * Opens the device's share sheet with the file (phones, and most desktop
 * browsers). Where files cannot be shared, saves the file and shares or copies
 * the link instead, so there is always something to send.
 */
async function shareQr(code: ManagerQrCode, property: Property, format: QrFormat | 'link'): Promise<ShareOutcome> {
  const title = `${QR_TYPE_COPY[code.type].posterTitle}: ${property.name}`;
  const text = shareText(code, property);
  try {
    if (format === 'link') {
      if (navigator.share) {
        await navigator.share({ title, text: `${QR_TYPE_COPY[code.type].posterTitle} at ${property.name}`, url: code.url });
        return 'shared';
      }
      await navigator.clipboard.writeText(code.url);
      return 'downloaded-and-copied';
    }
    const file = await qrFile(code, property, format);
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title, text });
      return 'shared';
    }
    saveBlob(file, file.name);
    try {
      await navigator.clipboard.writeText(code.url);
      return 'downloaded-and-copied';
    } catch {
      return 'downloaded';
    }
  } catch (error) {
    if ((error as { name?: string })?.name === 'AbortError') return 'cancelled';
    throw error;
  }
}

/** The property's Apply and Report codes, with downloads, replace and turn off. */
export function QrCodesSection({ property }: { property: Property }) {
  const { user } = useUser();
  const { toast } = useToast();
  const [view, setView] = useState<ManagerQrCodes | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState<Busy>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setStatus('loading');
    try {
      const result = await getQrCodes(await user.getIdToken(), property.id);
      if (!result.ok) throw new Error(result.message);
      setView(result.view);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [user, property.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const change = async (type: QrCodeType, task: Change) => {
    if (!user || busy) return;
    setBusy({ type, task });
    try {
      const result = await CHANGES[task](await user.getIdToken(), property.id, type);
      if (!result.ok) {
        toast({ variant: 'destructive', title: 'The code was not changed', description: result.message });
        return;
      }
      setView(result.view);
      toast(CHANGE_TOASTS[task]);
    } catch {
      toast({ variant: 'destructive', title: 'The code was not changed', description: 'Check your connection and try again.' });
    } finally {
      setBusy(null);
    }
  };

  const download = async (code: ManagerQrCode, task: 'poster' | 'png' | 'svg') => {
    if (busy) return;
    setBusy({ type: code.type, task });
    try {
      const file = await qrFile(code, property, task);
      saveBlob(file, file.name);
    } catch {
      toast({ variant: 'destructive', title: 'Download failed', description: 'Please try again.' });
    } finally {
      setBusy(null);
    }
  };

  const share = async (code: ManagerQrCode, format: QrFormat | 'link') => {
    if (busy) return;
    setBusy({ type: code.type, task: 'share' });
    try {
      const outcome = await shareQr(code, property, format);
      if (outcome === 'downloaded-and-copied') {
        toast({ title: format === 'link' ? 'Link copied' : 'Saved, and link copied', description: 'Paste it into WhatsApp, an email or a message.' });
      } else if (outcome === 'downloaded') {
        toast({ title: 'Saved to your device', description: 'Attach the file to a message to share it.' });
      }
    } catch {
      toast({ variant: 'destructive', title: 'Could not share', description: 'Download the file and attach it instead.' });
    } finally {
      setBusy(null);
    }
  };

  const hasCodes = Boolean(view && (view.codes.apply || view.codes.report));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <QrCode className="h-5 w-5" />
          QR codes
        </CardTitle>
        <CardDescription>
          Put these up at {property.name}. People scan them with their phone camera, with no app or account, and what they send
          comes straight to you.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {status === 'loading' && (
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-64 rounded-xl" />
            <Skeleton className="h-64 rounded-xl" />
          </div>
        )}

        {status === 'error' && (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed p-5 sm:flex-row sm:items-center">
            <p className="flex-1 text-sm text-muted-foreground">We could not load this property&apos;s codes.</p>
            <Button variant="outline" onClick={() => void load()}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Try again
            </Button>
          </div>
        )}

        {status === 'ready' && view && !view.canIssue && !hasCodes && <PortfolioUpsell />}

        {status === 'ready' && view && (view.canIssue || hasCodes) && (
          <div className="flex flex-col gap-4">
            {!view.canIssue && (
              <div className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 sm:flex-row sm:items-center">
                <p className="flex-1">
                  Your plan no longer includes QR codes, so these codes may stop working. Choose Portfolio to keep them active and to
                  create or replace codes.
                </p>
                <Button asChild size="sm" variant="outline" className="shrink-0">
                  <Link href="/billing">Grow your plan</Link>
                </Button>
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {QR_TYPES.map((type) => (
                <QrCodeCard
                  key={type}
                  type={type}
                  code={view.codes[type]}
                  property={property}
                  canIssue={view.canIssue}
                  busy={busy}
                  onChange={(task) => void change(type, task)}
                  onDownload={(code, task) => void download(code, task)}
                  onShare={(code, format) => void share(code, format)}
                />
              ))}
            </div>
            {view.codes.report && <EmergencyContactSetting property={property} />}
            <p className="text-xs text-muted-foreground">
              Print posters at 100% on A4. If you resize a code for your own signs, keep it at least 3 cm wide, dark on a light
              background.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function PortfolioUpsell() {
  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-muted/40 p-5 sm:flex-row sm:items-center">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Lock className="h-5 w-5" />
      </div>
      <div className="flex-1">
        <p className="font-semibold">Included with Portfolio</p>
        <p className="mt-1 text-sm text-muted-foreground">
          One code for people who want to rent here, and one for residents to report repairs and complaints. Applications and
          reports arrive in Mwine, ready for you to act on.
        </p>
      </div>
      <Button asChild className="shrink-0">
        <Link href="/billing">View plans</Link>
      </Button>
    </div>
  );
}

export type QrCodeCardProps = {
  type: QrCodeType;
  code: ManagerQrCode | null;
  property: Property;
  canIssue: boolean;
  busy: Busy;
  onChange: (task: Change) => void;
  onDownload: (code: ManagerQrCode, task: 'poster' | 'png' | 'svg') => void;
  onShare?: (code: ManagerQrCode, format: QrFormat | 'link') => void;
};

export function QrCodeCard({ type, code, property, canIssue, busy, onChange, onDownload, onShare }: QrCodeCardProps) {
  const copy = QR_TYPE_COPY[type];
  const [confirm, setConfirm] = useState<'replace' | 'turn-off' | null>(null);
  const [copied, setCopied] = useState(false);
  const matrix = useMemo(() => (code ? qrMatrix(code.url) : null), [code]);
  const path = useMemo(() => (matrix ? qrPath(matrix) : ''), [matrix]);
  const working = (task: NonNullable<Busy>['task']) => busy?.type === type && busy.task === task;
  const anyBusy = busy !== null;
  const needsUnits = type === 'report' && !propertyUnits(property);

  const copyLink = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked; the link is on screen to copy by hand.
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-xl border p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold', CHIP_STYLES[type])}>{copy.name}</span>
          <p className="mt-2 text-sm text-muted-foreground">{copy.description}</p>
        </div>
        {code && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" disabled={anyBusy} aria-label={`More options for the ${copy.name} code`}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={!canIssue} onSelect={() => setConfirm('replace')}>
                <RefreshCw className="mr-2 h-4 w-4" />
                Replace code
              </DropdownMenuItem>
              <DropdownMenuItem className="text-destructive" onSelect={() => setConfirm('turn-off')}>
                <Power className="mr-2 h-4 w-4" />
                Turn off
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {code && matrix ? (
        <>
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            <div className="shrink-0 rounded-lg border bg-white p-1.5">
              <svg
                viewBox={`0 0 ${matrix.size} ${matrix.size}`}
                width={148}
                height={148}
                shapeRendering="crispEdges"
                role="img"
                aria-label={`QR code: ${copy.posterTitle}, ${property.name}`}
              >
                <rect width={matrix.size} height={matrix.size} fill="#FFFFFF" />
                <path d={path} fill="#000000" />
              </svg>
            </div>
            <div className="w-full min-w-0 flex-1 space-y-3">
              <div>
                <p className="text-xs text-muted-foreground">Opens</p>
                <div className="flex items-center gap-1">
                  <code className="min-w-0 break-all text-xs">{typedUrl(code.url)}</code>
                  <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => void copyLink()} aria-label="Copy link">
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs text-muted-foreground">Scans</p>
                  <p className="font-semibold">{code.scanCount.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Last scan</p>
                  <p className="font-semibold">
                    {code.lastScannedAt ? `${formatDistanceToNow(new Date(code.lastScannedAt))} ago` : 'Not yet'}
                  </p>
                </div>
              </div>
              {code.createdAt && <p className="text-xs text-muted-foreground">Created {formatDocDate(code.createdAt)}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => onDownload(code, 'poster')} disabled={anyBusy}>
              {working('poster') ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}
              Poster (PDF)
            </Button>
            <Button variant="outline" onClick={() => onDownload(code, 'png')} disabled={anyBusy}>
              {working('png') ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImageDown className="mr-2 h-4 w-4" />}
              PNG
            </Button>
            <Button variant="outline" onClick={() => onDownload(code, 'svg')} disabled={anyBusy}>
              <ImageDown className="mr-2 h-4 w-4" />
              SVG
            </Button>
          </div>
          {onShare && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" className="w-full" disabled={anyBusy}>
                  {working('share') ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Share2 className="mr-2 h-4 w-4" />}
                  Share
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="center" className="w-56">
                <DropdownMenuLabel>Share as</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => onShare(code, 'poster')}>
                  <FileDown className="mr-2 h-4 w-4" />
                  Poster (PDF), ready to print
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onShare(code, 'png')}>
                  <ImageDown className="mr-2 h-4 w-4" />
                  Image (PNG), for WhatsApp
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onShare(code, 'svg')}>
                  <ImageDown className="mr-2 h-4 w-4" />
                  Vector (SVG), for a designer
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => onShare(code, 'link')}>
                  <Link2 className="mr-2 h-4 w-4" />
                  Link only
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {needsUnits && (
            <p className="text-xs text-muted-foreground">Set up units above, so residents can pick theirs when they report a problem.</p>
          )}
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-6 text-center">
          <QrCode className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No {type === 'apply' ? 'Apply' : 'Report'} code for this property yet.</p>
          <Button onClick={() => onChange('create')} disabled={!canIssue || anyBusy}>
            {working('create') && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Create code
          </Button>
        </div>
      )}

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === 'replace' ? 'Replace this code?' : 'Turn off this code?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === 'replace'
                ? 'Printed posters with the current code stop working straight away. You will need to print and put up the new poster.'
                : 'Printed posters stop working straight away. Anyone who scans one will see that the code is no longer active. You can create a new code later.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current code</AlertDialogCancel>
            <AlertDialogAction
              className={confirm === 'turn-off' ? 'bg-destructive hover:bg-destructive/90' : undefined}
              onClick={() => {
                if (confirm) onChange(confirm);
                setConfirm(null);
              }}
            >
              {confirm === 'replace' ? 'Replace code' : 'Turn off code'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
