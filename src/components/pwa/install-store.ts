'use client';

/**
 * Whether Assetta can be installed as an app, shared by the install card and
 * the Settings entry. Chrome, Edge and Samsung Internet hand us a
 * `beforeinstallprompt` event to show their own install dialog later; iPhones
 * and iPads have no such event, so they get "Share, then Add to Home Screen".
 */
import { useSyncExternalStore } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

declare global {
  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent;
  }
}

export type InstallState = {
  /** Already running as an installed app. */
  installed: boolean;
  /** The browser offered its own install dialog. */
  canPrompt: boolean;
  /** iPhone or iPad, where installing is done from the Share menu. */
  ios: boolean;
};

let deferred: BeforeInstallPromptEvent | null = null;
let state: InstallState = { installed: false, canPrompt: false, ios: false };
const listeners = new Set<() => void>();
let started = false;

const INSTALLED_KEY = 'assetta_app_installed';

function set(next: Partial<InstallState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function runningInstalled(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let rememberedInstall = false;
  try {
    rememberedInstall = localStorage.getItem(INSTALLED_KEY) === '1';
  } catch {
    // Storage can be blocked; the browser's own checks still apply.
  }
  set({ ios, installed: runningInstalled() || rememberedInstall });

  window.addEventListener('beforeinstallprompt', (event) => {
    // Keep the browser's mini bar away; the card offers installing at a better moment.
    event.preventDefault();
    deferred = event;
    // The browser only offers this when the app is not installed.
    set({ canPrompt: true, installed: runningInstalled() });
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    try {
      localStorage.setItem(INSTALLED_KEY, '1');
    } catch {
      // Nothing to remember it in.
    }
    set({ installed: true, canPrompt: false });
  });
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const serverState: InstallState = { installed: true, canPrompt: false, ios: false };

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, () => state, () => serverState);
}

/** Shows the browser's install dialog. Resolves true if the person installed. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const event = deferred;
  deferred = null;
  set({ canPrompt: false });
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome === 'accepted';
}

// Listen from the moment this module loads: the browser can offer installing before any component mounts.
if (typeof window !== 'undefined') start();
