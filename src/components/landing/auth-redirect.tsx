'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Sends signed-in customers from the landing page straight to their dashboard,
 * lazy-loading only Firebase Auth in the background so the landing page never
 * blocks on Firestore, data providers, or a loading screen.
 */
export function AuthRedirect() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    (async () => {
      try {
        const [{ getApp, getApps, initializeApp }, { getAuth, onAuthStateChanged }, { firebaseConfig }] =
          await Promise.all([
            import('firebase/app'),
            import('firebase/auth'),
            import('@/firebase/config'),
          ]);
        if (cancelled) return;

        let app;
        if (getApps().length > 0) {
          app = getApp();
        } else {
          try {
            app = initializeApp();
          } catch {
            app = initializeApp(firebaseConfig);
          }
        }

        const auth = getAuth(app);
        unsubscribe = onAuthStateChanged(auth, (user) => {
          if (!cancelled && user) {
            router.replace('/dashboard');
          }
        });
      } catch {
        // Stay on the landing page if Auth cannot initialize.
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [router]);

  return null;
}
