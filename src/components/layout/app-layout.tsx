'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Header } from './header';
import { Loader2 } from 'lucide-react';
import { useUser } from '@/firebase';
import { useSubscription } from '@/hooks/use-subscription';
import { IntroTutorial } from '../tutorial/intro-tutorial';
import { LegalConsentPrompt } from '@/components/legal/legal-consent-prompt';
import { Sidebar } from './sidebar';

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/properties': 'Property Management',
  '/tenants': 'Tenant Management',
  '/billing': 'Billing & Subscription',
  '/settings': 'Settings',
  '/communication': 'Communication Center',
  '/automations': 'Automations',
  '/requests': 'Requests',
  '/reports': 'Reports',
  '/utilities': 'Utility Management',
  '/tax': 'Rental Tax',
  '/inventory': 'Inventory Management',
  '/calendar': 'Calendar',
};

export function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, isUserLoading } = useUser();
  const { subscription, isLoading: isSubscriptionLoading } = useSubscription();
  const router = useRouter();

  const isAuthPage = ['/', '/login', '/signup', '/verify-email'].includes(pathname);
  const isBillingPage = pathname === '/billing';

  useEffect(() => {
    if (isUserLoading || isSubscriptionLoading) return;

    if (!user && !isAuthPage) {
      router.push('/login');
      return;
    }

    if (user && subscription.isGated && !isBillingPage && !isAuthPage) {
      router.push(subscription.isTrialAvailable ? '/verify-email' : '/billing');
    }
  }, [isUserLoading, isSubscriptionLoading, user, isAuthPage, isBillingPage, subscription.isGated, subscription.isTrialAvailable, router]);

  // Extract page title based on pathname mapping
  let pageTitle = PAGE_TITLES[pathname] || '';

  // Handle dynamic routes like /properties/[id]
  if (!pageTitle) {
    if (pathname.startsWith('/properties/')) pageTitle = 'Property Details';
    if (pathname.startsWith('/tenants/')) pageTitle = 'Tenant Details';
  }

  if ((isUserLoading || isSubscriptionLoading) && !isAuthPage) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (isAuthPage) {
    return <>{children}</>;
  }

  return (
    <div className="flex h-screen h-dvh w-full overflow-hidden bg-background/50">
      <Sidebar />
      <div className="flex flex-1 flex-col h-full overflow-hidden sm:pl-20 transition-all duration-300">
        <Header pageTitle={pageTitle} />
        {/* `relative` makes this the containing block for absolutely positioned
            descendants, such as the hidden inputs Radix adds to selects, radios and
            checkboxes inside forms. Without it they escape this scroll area and
            stretch the page, which then scrolls past the end of the content. */}
        <main className="relative flex-1 overflow-y-auto overscroll-contain p-4 sm:p-8 animate-in fade-in duration-500">
          <div className="mx-auto max-w-7xl">
            {children}
          </div>
        </main>
        <IntroTutorial />
        <LegalConsentPrompt />
      </div>
    </div>
  );
}
