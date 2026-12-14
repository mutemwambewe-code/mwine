'use client';

import { useEffect, useState, type ChangeEvent } from 'react';
import Link from 'next/link';
import { ImagePlus, Loader2, Lock, Palette, Trash2 } from 'lucide-react';
import { getInvoiceBranding, saveInvoiceBranding } from '@/app/actions/invoice-branding';
import { InvoicePreview } from '@/components/communication/invoice-preview';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useUser } from '@/firebase';
import { useRentPaymentDetails } from '@/hooks/use-rent-payment-details';
import { useToast } from '@/hooks/use-toast';
import {
  BRANDING_ACCENT_PRESETS,
  DEFAULT_INVOICE_BRANDING,
  MAX_LOGO_DATA_URL_LENGTH,
  MAX_RAW_UPLOAD_BYTES,
  ensureReadableAccentColor,
  type InvoiceBranding,
} from '@/lib/invoice-branding';
import { cn } from '@/lib/utils';

async function compressLogoFile(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/jpg'].includes(file.type)) {
    throw new Error('Please choose a PNG or JPG image.');
  }
  if (file.size > MAX_RAW_UPLOAD_BYTES) {
    throw new Error('That image is larger than 4 MB. Please upload a smaller PNG or JPG file.');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new window.Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Could not read that image.'));
      element.src = bitmapUrl;
    });

    const maxW = 320;
    const maxH = 96;
    const scale = Math.min(1, maxW / img.width, maxH / img.height);
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser canvas is unavailable.');

    const isPng = file.type === 'image/png';
    if (!isPng) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.85);
    if (dataUrl.length > MAX_LOGO_DATA_URL_LENGTH) {
      // Fall back to white-backed JPEG compression if a detailed PNG exceeds the cap.
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    }
    if (dataUrl.length > MAX_LOGO_DATA_URL_LENGTH) {
      throw new Error('That logo is still too large after compression. Please choose a simpler image.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function InvoiceBrandingSettings() {
  const { user } = useUser();
  const { details: paymentDetails } = useRentPaymentDetails();
  const { toast } = useToast();

  const [draft, setDraft] = useState<InvoiceBranding>(DEFAULT_INVOICE_BRANDING);
  const [canCustomise, setCanCustomise] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await getInvoiceBranding(await user.getIdToken());
        if (!cancelled && res.ok) {
          setDraft(res.branding);
          setCanCustomise(res.canCustomise);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function onLogoUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressLogoFile(file);
      setDraft((prev) => ({ ...prev, enabled: true, logoDataUrl: dataUrl }));
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Logo not uploaded',
        description: err?.message || 'Please choose a smaller PNG or JPG file.',
      });
    }
  }

  async function onSave() {
    if (!user) return;
    setSaving(true);
    try {
      const res = await saveInvoiceBranding(await user.getIdToken(), draft);
      if (!res.ok) throw new Error(res.message);
      if (res.branding) setDraft(res.branding);
      toast({ title: 'Branding saved', description: 'Future invoices and PDFs will use these settings.' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Could not save branding', description: err?.message || 'Try again.' });
    } finally {
      setSaving(false);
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
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Palette className="h-5 w-5 text-primary" /> Custom Invoice Branding
            </CardTitle>
            <CardDescription>
              Add your logo, accent colour, business details and footer note. Accounts without custom branding use the
              default Mwine style.
            </CardDescription>
          </div>
          {canCustomise && (
            <div className="flex items-center gap-2">
              <Label htmlFor="enable-invoice-branding" className="text-sm font-semibold">
                Use custom branding
              </Label>
              <Switch
                id="enable-invoice-branding"
                checked={draft.enabled}
                onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, enabled: checked }))}
              />
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {!canCustomise && (
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 p-4 sm:flex-row sm:items-center">
            <Lock className="h-5 w-5 shrink-0 text-primary" />
            <p className="flex-1 text-sm text-muted-foreground">
              Custom invoice branding is included on <strong>Mwine Pro</strong> and <strong>Portfolio</strong> plans.
            </p>
            <Button asChild size="sm">
              <Link href="/billing">Grow your plan</Link>
            </Button>
          </div>
        )}

        <div className={cn('grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]', !canCustomise && 'pointer-events-none opacity-60')}>
          <div className="space-y-5">
            {/* Logo upload & alignment */}
            <div className="space-y-2.5 rounded-xl border border-border p-4">
              <Label className="text-sm font-semibold">Logo (PNG or JPG)</Label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 text-xs font-semibold hover:bg-muted">
                  <ImagePlus className="h-4 w-4" />
                  {draft.logoDataUrl ? 'Replace logo' : 'Upload logo'}
                  <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={onLogoUpload} />
                </label>
                {draft.logoDataUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setDraft((prev) => ({ ...prev, logoDataUrl: '' }))}
                  >
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Remove
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <span className="text-xs text-muted-foreground">Position:</span>
                {(['left', 'right'] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, logoPosition: pos }))}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-xs font-semibold capitalize',
                      draft.logoPosition === pos ? 'border-primary bg-primary text-primary-foreground' : 'border-border'
                    )}
                  >
                    Top {pos}
                  </button>
                ))}
              </div>
            </div>

            {/* Accent colour */}
            <div className="space-y-2.5 rounded-xl border border-border p-4">
              <Label className="text-sm font-semibold">Accent colour</Label>
              <p className="text-xs text-muted-foreground">
                Used for headings, divider bar and totals. Light colours are darkened automatically so text stays clear.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {BRANDING_ACCENT_PRESETS.map((preset) => (
                  <button
                    key={preset.hex}
                    type="button"
                    title={preset.label}
                    onClick={() => setDraft((prev) => ({ ...prev, enabled: true, accentColor: preset.hex }))}
                    className={cn(
                      'h-8 w-8 rounded-full border-2 transition-transform hover:scale-105',
                      draft.accentColor.toUpperCase() === preset.hex ? 'border-foreground ring-2 ring-ring' : 'border-transparent'
                    )}
                    style={{ backgroundColor: preset.hex }}
                    aria-label={preset.label}
                  />
                ))}
                <label className="ml-1 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  Custom
                  <input
                    type="color"
                    value={draft.accentColor}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        enabled: true,
                        accentColor: ensureReadableAccentColor(e.target.value),
                      }))
                    }
                    className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent p-0.5"
                  />
                </label>
              </div>
            </div>

            {/* Business details */}
            <div className="space-y-3 rounded-xl border border-border p-4">
              <Label className="text-sm font-semibold">Business details on invoices</Label>
              <Input
                placeholder="Business name (e.g. Kabwe Properties Ltd)"
                maxLength={80}
                value={draft.businessName}
                onChange={(e) => setDraft((prev) => ({ ...prev, businessName: e.target.value }))}
              />
              <Input
                placeholder="Address (e.g. Plot 412, Independence Ave, Lusaka)"
                maxLength={140}
                value={draft.businessAddress}
                onChange={(e) => setDraft((prev) => ({ ...prev, businessAddress: e.target.value }))}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  placeholder="Phone (e.g. +260 97 123 4567)"
                  maxLength={40}
                  value={draft.businessPhone}
                  onChange={(e) => setDraft((prev) => ({ ...prev, businessPhone: e.target.value }))}
                />
                <Input
                  type="email"
                  placeholder="Email (e.g. accounts@example.co.zm)"
                  maxLength={120}
                  value={draft.businessEmail}
                  onChange={(e) => setDraft((prev) => ({ ...prev, businessEmail: e.target.value }))}
                />
              </div>
              <Input
                placeholder="Optional footer line (e.g. Thank you for renting with us)"
                maxLength={180}
                value={draft.footerText}
                onChange={(e) => setDraft((prev) => ({ ...prev, footerText: e.target.value }))}
              />
            </div>

            <Button onClick={() => void onSave()} disabled={saving || !canCustomise} className="w-full sm:w-auto">
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save invoice branding
            </Button>
          </div>

          {/* Live preview */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Live preview</p>
            <InvoicePreview
              items={[{ description: 'Monthly rent — Apartment 4B', amount: 4500 }]}
              totalAmount={4500}
              dueDate={new Date()}
              landlordName={user?.displayName || 'Your Name'}
              payment={paymentDetails}
              branding={draft}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
