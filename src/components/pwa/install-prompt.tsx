'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Download, Share, SquarePlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useUser } from '@/firebase';
import { promptInstall, useInstallState } from './install-store';

/**
 * Invites people to add Assetta to their home screen: a small card, never a
 * blocking dialog, shown once someone has spent a little time in the app, and
 * resting for a while after "Not now". Installed apps never see it again.
 */
const SHOW_AFTER_MS = 30_000;
const REST_DAYS = 14;
/** After this many "Not now"s, only the Settings entry offers it. */
const MAX_ASKS = 3;
const QUIET_PATHS = ['/billing', '/verify-email', '/login', '/signup'];
const KEY = 'assetta_install_prompt';

type Memory = { asks: number; restUntil: string | null };

function remember(): Memory {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return { asks: Number(saved?.asks) || 0, restUntil: typeof saved?.restUntil === 'string' ? saved.restUntil : null };
  } catch {
    return { asks: 0, restUntil: null };
  }
}

function store(memory: Memory) {
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    // Without storage the card simply asks again next time.
  }
}

export function InstallPrompt() {
  const { user } = useUser();
  const pathname = usePathname();
  const install = useInstallState();
  const [open, setOpen] = useState(false);
  const available = !install.installed && (install.canPrompt || install.ios);

  useEffect(() => {
    if (!user || !available || open) return;
    const memory = remember();
    if (memory.asks >= MAX_ASKS) return;
    if (memory.restUntil && Date.parse(memory.restUntil) > Date.now()) return;
    const timer = window.setTimeout(() => {
      const busy =
        QUIET_PATHS.some((path) => window.location.pathname.startsWith(path)) ||
        Boolean(document.querySelector('[role="dialog"], [role="alertdialog"], [aria-label="Feedback"]'));
      if (!busy) setOpen(true);
    }, SHOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [user, available, open, pathname]);

  if (!open || !available) return null;

  const notNow = () => {
    const memory = remember();
    store({ asks: memory.asks + 1, restUntil: new Date(Date.now() + REST_DAYS * 86_400_000).toISOString() });
    setOpen(false);
  };

  const installNow = async () => {
    const accepted = await promptInstall();
    if (!accepted) notNow();
    else setOpen(false);
  };

  return (
    <aside
      aria-label="Install Assetta"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-2xl border bg-card p-4 shadow-2xl animate-in slide-in-from-bottom-4 fade-in duration-300 sm:left-auto sm:right-6 sm:bottom-6 sm:mx-0 sm:w-96"
    >
      <div className="flex items-start gap-3">
        <Image src="/icons/icon-192x192.png" width={44} height={44} alt="" className="rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug">Keep Assetta one tap away</p>
          <p className="mt-0.5 text-sm text-muted-foreground">Install it on this device: it opens full screen, and your recent records are there even when the signal drops.</p>
        </div>
        <button type="button" onClick={notNow} className="rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label="Not now">
          <X className="h-4 w-4" />
        </button>
      </div>
      {install.canPrompt ? (
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={notNow}>
            Not now
          </Button>
          <Button size="sm" onClick={() => void installNow()}>
            <Download className="mr-2 h-4 w-4" />
            Install
          </Button>
        </div>
      ) : (
        <IosSteps onDone={notNow} />
      )}
    </aside>
  );
}

/** iPhone and iPad: there is no install button, so show the two taps. */
export function IosSteps({ onDone }: { onDone?: () => void }) {
  return (
    <div className="mt-3 space-y-2 text-sm">
      <p className="flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-xs font-bold">1</span>
        Tap <Share className="h-4 w-4 text-primary" aria-label="Share" /> at the bottom of Safari
      </p>
      <p className="flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-xs font-bold">2</span>
        Choose <SquarePlus className="h-4 w-4 text-primary" aria-hidden /> <span className="font-medium">Add to Home Screen</span>
      </p>
      {onDone && (
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={onDone}>
            Got it
          </Button>
        </div>
      )}
    </div>
  );
}
