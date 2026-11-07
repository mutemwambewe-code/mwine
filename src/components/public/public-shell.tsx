import type { ReactNode } from 'react';
import { PUBLIC_COPY } from './copy';

/**
 * The frame for public pages: phone-first, server-rendered and light enough for
 * a slow connection. The header always shows the Assetta name and address, which
 * printed posters tell people to look for.
 */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-14 w-full max-w-xl items-center justify-between px-4">
          {/* A plain 8 KB image, so the header costs no script on a slow connection. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/email/assetta-wordmark.png" alt="Assetta" width={104} height={26} className="h-[26px] w-auto" />
          <span className="text-xs font-semibold tracking-wide text-muted-foreground">assetta.site</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6 sm:py-10">{children}</main>
      <footer className="mx-auto w-full max-w-xl px-4 pb-10 text-xs leading-relaxed text-muted-foreground">
        {PUBLIC_COPY.footer}{' '}
        <a href="/privacy" className="font-semibold underline underline-offset-2 hover:text-foreground">
          {PUBLIC_COPY.privacy}
        </a>
      </footer>
    </div>
  );
}
