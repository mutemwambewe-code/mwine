'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { isPublicPath } from '@/lib/public-paths';
import { BrandedLoader } from '@/components/layout/branded-loader';

/**
 * The landlord app, loaded as its own chunk so the public pages never download
 * Firebase, the data providers or the payment script.
 */
const AppProviderTree = dynamic(
  () => import('@/components/providers/app-provider-tree').then((module) => module.AppProviderTree),
  { loading: () => <BrandedLoader /> }
);

export function ClientProviders({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // Pages behind QR codes, report tracking and the privacy notice render on
  // their own: no sign-in or billing redirect, sidebar, tutorial or prompts.
  // A signed-in manager who scans a code sees exactly what a tenant sees.
  if (isPublicPath(pathname)) return <>{children}</>;

  return <AppProviderTree>{children}</AppProviderTree>;
}
