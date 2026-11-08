import type { Metadata } from 'next';
import './globals.css';
import { ClientProviders } from '@/components/providers/client-providers';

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
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=PT+Sans:ital,wght@0,400;0,700;1,400;1,700&display=swap" rel="stylesheet" />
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
