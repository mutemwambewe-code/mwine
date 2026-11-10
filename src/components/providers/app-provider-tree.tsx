'use client';

import Script from 'next/script';
import { usePathname } from 'next/navigation';
import { AppProviders } from '@/components/providers/app-providers';
import { FirebaseClientProvider } from '@/firebase';
import { PropertyProvider } from '@/components/properties/property-provider';
import { TenantProvider } from '@/components/tenants/tenant-provider';
import { TemplateProvider } from '@/components/communication/template-provider';
import { MessageLogProvider } from '@/components/communication/message-log-provider';
import { AppLayout } from '@/components/layout/app-layout';
import { Toaster } from '@/components/ui/toaster';
import { TutorialProvider } from '../tutorial/tutorial-provider';
import { InstallPrompt } from '../pwa/install-prompt';
import { UtilityProvider } from '../utilities/utility-provider';
import { FeedbackPrompt } from '../feedback/feedback-prompt';
import { UnitAllowanceProvider } from '../billing/unit-allowance';
import { OfflineSupport } from '../pwa/offline-support';
import { SubscriptionProvider } from '@/hooks/use-subscription';
import { getLencoScriptUrl } from '@/lib/lenco-sdk';

/** Prompts meant for people using the app, not for visitors on the landing page. */
function AppPrompts() {
  const pathname = usePathname();
  if (pathname === '/') return null;

  return (
    <>
      <OfflineSupport />
      <InstallPrompt />
      <FeedbackPrompt />
    </>
  );
}

/**
 * Everything the landlord app needs: Firebase, the data providers, the sidebar
 * layout with its sign-in and billing redirects, prompts, and an early load of
 * the Lenco payment script (loadLencoSdk adds it on demand if this has not run).
 */
export function AppProviderTree({ children }: { children: React.ReactNode }) {
  return (
    <AppProviders>
      <Script src={getLencoScriptUrl()} strategy="afterInteractive" />
      <FirebaseClientProvider>
        <SubscriptionProvider>
          <TutorialProvider>
            <PropertyProvider>
              <UnitAllowanceProvider>
              <TenantProvider>
                <TemplateProvider>
                  <MessageLogProvider>
                    <UtilityProvider>
                      <AppLayout>
                        <>
                          {children}
                          <AppPrompts />
                        </>
                      </AppLayout>
                    </UtilityProvider>
                  </MessageLogProvider>
                </TemplateProvider>
              </TenantProvider>
              </UnitAllowanceProvider>
            </PropertyProvider>
            <Toaster />
          </TutorialProvider>
        </SubscriptionProvider>
      </FirebaseClientProvider>
    </AppProviders>
  );
}
