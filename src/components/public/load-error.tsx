'use client';

import { startTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { PUBLIC_COPY } from './copy';

/**
 * Shown when a public page fails to load, usually a dropped connection. Kept
 * apart from the inactive notice so a network problem is never mistaken for a
 * dead code.
 */
export function LoadError({ reset }: { reset: () => void }) {
  const router = useRouter();
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });

  return (
    <section className="rounded-2xl border border-border bg-card px-6 py-12 text-center shadow-sm">
      <h1 className="text-xl font-bold text-brand-navy">{PUBLIC_COPY.loadError.title}</h1>
      <p className="mt-2 text-muted-foreground">{PUBLIC_COPY.loadError.body}</p>
      <Button type="button" size="lg" className="mt-6 h-12 rounded-xl px-8 text-base" onClick={retry}>
        {PUBLIC_COPY.loadError.retry}
      </Button>
    </section>
  );
}
