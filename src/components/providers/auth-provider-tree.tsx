'use client';

import { AppProviders } from '@/components/providers/app-providers';
import { Toaster } from '@/components/ui/toaster';
import { FirebaseClientProvider } from '@/firebase';

/**
 * Minimal provider tree for /login, /signup, and /verify-email.
 * Gives auth pages Firebase Auth/Firestore and toasts without booting
 * collection listeners, Lenco's payment script, or the dashboard shell.
 */
export function AuthProviderTree({ children }: { children: React.ReactNode }) {
  return (
    <AppProviders>
      <FirebaseClientProvider>
        {children}
        <Toaster />
      </FirebaseClientProvider>
    </AppProviders>
  );
}
