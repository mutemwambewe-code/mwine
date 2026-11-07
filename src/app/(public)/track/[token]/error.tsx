'use client';

import { LoadError } from '@/components/public/load-error';

export default function TrackReportError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <LoadError reset={reset} />;
}
