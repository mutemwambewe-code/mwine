import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ApplyPage } from '@/components/public/apply-page';
import { ReportPage } from '@/components/public/report-page';
import { ScanBeacon } from '@/components/public/scan-beacon';
import { PUBLIC_COPY } from '@/components/public/copy';
import { turnstileMode, turnstileSiteKey } from '@/lib/qr/protect';
import { resolveQrCode } from '@/lib/qr/resolve';

// Every request looks the code up again, so a revoked or replaced code stops
// working on the next scan and nothing is cached.
export const dynamic = 'force-dynamic';

// generateMetadata and the page share one lookup per request.
const resolve = cache((token: string) => resolveQrCode(token));

type Props = { params: Promise<{ token: string }> };

const PRIVATE_PAGE = { robots: { index: false, follow: false }, referrer: 'strict-origin' } satisfies Metadata;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolved = await resolve((await params).token);
  if (!resolved) return { ...PRIVATE_PAGE, title: 'Assetta' };

  const action = resolved.view.type === 'apply' ? PUBLIC_COPY.apply.eyebrow : PUBLIC_COPY.report.eyebrow;
  return { ...PRIVATE_PAGE, title: `${action} · ${resolved.view.property.name}` };
}

export default async function QrCodePage({ params }: Props) {
  const resolved = await resolve((await params).token);
  if (!resolved) notFound();

  // Only the view is rendered. The owner's ID and the property ID never reach the page.
  const { view } = resolved;
  return (
    <>
      {view.type === 'apply' ? (
        <ApplyPage view={view} check={turnstileMode()} siteKey={turnstileSiteKey()} />
      ) : (
        <ReportPage view={view} check={turnstileMode()} siteKey={turnstileSiteKey()} />
      )}
      <ScanBeacon />
    </>
  );
}
