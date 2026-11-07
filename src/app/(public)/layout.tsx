import type { ReactNode } from 'react';
import { PublicShell } from '@/components/public/public-shell';

/**
 * Pages anyone can open without an account. ClientProviders recognises these
 * paths (src/lib/public-paths.ts) and leaves out the landlord app entirely.
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return <PublicShell>{children}</PublicShell>;
}
