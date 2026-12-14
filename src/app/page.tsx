import type { Metadata } from 'next';
import { brandFont } from '@/lib/fonts';
import { AuthRedirect } from '@/components/landing/auth-redirect';
import { LandingPage } from '@/components/landing/landing-page';
import { PLATFORM_FEE } from '@/lib/pricing';


const TITLE = 'Mwine | Ownership. Intelligence. Control.';
const DESCRIPTION =
  'A property management platform built in Zambia, for owners. Track rent, automate SMS and email reminders, send branded invoices, and stay in control.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: 'https://assetta.site',
    siteName: 'Mwine',
    type: 'website',
    locale: 'en_ZM',
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Mwine',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  url: 'https://assetta.site',
  description: DESCRIPTION,
  offers: { '@type': 'Offer', price: PLATFORM_FEE, priceCurrency: 'ZMW' },
};

export default function Home() {
  return (
    <div className={`landing ${brandFont.className}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <AuthRedirect />
      <LandingPage />
    </div>
  );
}
