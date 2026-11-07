import type { Metadata } from 'next';
import './globals.css';
import { ClientProviders } from '@/components/providers/client-providers';
import { AppLogo } from '@/components/layout/app-logo';
import { InstallPrompt } from '@/components/pwa/install-prompt';
import Script from 'next/script';
import { getLencoScriptUrl } from '@/lib/lenco-sdk';

export const metadata: Metadata = {
  metadataBase: new URL('https://assetta.site'),
  title: 'Assetta',
  description: 'Your assets - optimized. Modern property management for Zambian landlords.',
  manifest: '/manifest.json',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const lencoUrl = getLencoScriptUrl();

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=PT+Sans:ital,wght@0,400;0,700;1,400;1,700&display=swap" rel="stylesheet" />
        <meta name="theme-color" content="#00144A" />
      </head>
      <body className="font-body antialiased">
        <Script src={lencoUrl} strategy="afterInteractive" />
        <ClientProviders>
          {children}
        </ClientProviders>
      </body>
    </html>
  );
}
