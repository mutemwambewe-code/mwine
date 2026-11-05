import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { AuthRedirect } from '@/components/landing/auth-redirect';
import { LandingPage } from '@/components/landing/landing-page';
import { PLATFORM_FEE } from '@/lib/pricing';

const landingFont = Plus_Jakarta_Sans({ subsets: ['latin'], display: 'swap' });

const TITLE = 'Assetta | The flagship platform for Zambian property portfolios';
const DESCRIPTION =
  'Every unit, every tenant and every kwacha in one precise view. See who owes rent, remind them all at once, and run your portfolio to a higher standard.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: 'https://assetta.site',
    siteName: 'Assetta',
    type: 'website',
    locale: 'en_ZM',
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Assetta',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  url: 'https://assetta.site',
  description: DESCRIPTION,
  offers: { '@type': 'Offer', price: PLATFORM_FEE, priceCurrency: 'ZMW' },
};

export default function Home() {
  return (
    <div className={`landing ${landingFont.className}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <AuthRedirect />
      <LandingPage />
    </div>
  );
}
