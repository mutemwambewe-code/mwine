'use client';

import { useEffect, useState } from 'react';
import { CloudOff, RefreshCw } from 'lucide-react';

/**
 * Registers the service worker (public/sw.js) in production, and shows a quiet
 * banner while the device is offline. Records already opened stay readable,
 * and changes made offline are saved on the device and sync when the signal
 * returns (Firestore's on-device cache, set up in src/firebase/index.ts).
 */
export function OfflineSupport() {
  const [offline, setOffline] = useState(false);
  const [backOnline, setBackOnline] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // Without it the app still works online; there is nothing to tell the user.
      });
    }

    setOffline(!navigator.onLine);
    let timer = 0;
    const goOffline = () => {
      window.clearTimeout(timer);
      setBackOnline(false);
      setOffline(true);
    };
    const goOnline = () => {
      setOffline(false);
      setBackOnline(true);
      timer = window.setTimeout(() => setBackOnline(false), 4000);
    };
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!offline && !backOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-[60] flex justify-center px-4 pt-2 animate-in slide-in-from-top-2 fade-in duration-300"
    >
      <div className="flex max-w-xl items-center gap-2 rounded-full border bg-card px-4 py-2 text-xs font-medium shadow-lg sm:text-sm">
        {offline ? (
          <>
            <CloudOff className="h-4 w-4 shrink-0 text-amber-600" />
            <span>You are offline. Changes are saved on this device and sync when you reconnect.</span>
          </>
        ) : (
          <>
            <RefreshCw className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>Back online. Syncing your changes.</span>
          </>
        )}
      </div>
    </div>
  );
}
