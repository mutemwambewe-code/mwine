import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TrackingStatus } from '@/components/public/tracking-status';
import { resolveTrackingToken } from '@/lib/qr/resolve';

// Always read the current status, and never cache a page whose link is a secret.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Report status · Assetta',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function TrackReportPage({ params }: { params: Promise<{ token: string }> }) {
  const view = await resolveTrackingToken((await params).token);
  if (!view) notFound();
  return <TrackingStatus view={view} />;
}
