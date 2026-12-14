'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { isPublicPath } from '@/lib/public-paths';
import { BrandedLoader } from '@/components/layout/branded-loader';

const AUTH_PATHS = new Set(['/login', '/signup', '/verify-email']);

const AuthProviderTree = dynamic(() =>
  import('@/components/providers/auth-provider-tree').then((module) => module.AuthProviderTree)
);

/**
 * The landlord app, loaded as its own chunk so public pages, the landing page,
 * and sign-in screens never download all data providers or the payment script.
 */
const AppProviderTree = dynamic(
  () => import('@/components/providers/app-provider-tree').then((module) => module.AppProviderTree),
  { loading: () => <BrandedLoader /> }
);

export function ClientProviders({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // Public token/legal pages and the marketing landing page render directly with
  // zero blocking loader or Firestore collection listeners.
  if (pathname === '/' || isPublicPath(pathname)) return <>{children}</>;

  // Auth routes only need Firebase Auth + Toaster, not the 6 collection listeners or Lenco SDK.
  if (AUTH_PATHS.has(pathname)) {
    return <AuthProviderTree>{children}</AuthProviderTree>;
  }

  return <AppProviderTree>{children}</AppProviderTree>;
}
