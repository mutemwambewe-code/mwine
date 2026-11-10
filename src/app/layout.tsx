import type { Metadata } from 'next';
import './globals.css';
import { ClientProviders } from '@/components/providers/client-providers';
import { brandFont } from '@/lib/fonts';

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
  return (
    <html lang="en" className={brandFont.variable} suppressHydrationWarning>
      <head>
        <meta name="theme-color" content="#00144A" />
      </head>
      <body className="font-body antialiased">
        {/* The Lenco payment script loads with the landlord app (AppProviderTree), not on public pages. */}
        <ClientProviders>
          {children}
        </ClientProviders>
      </body>
    </html>
  );
}
