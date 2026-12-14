import Link from 'next/link';
import { COMPANY, supplierLine } from '@/lib/legal/company';
import {
  ArrowRight,
  Check,
  FileText,
  LockKeyhole,
  Mail,
  MapPin,
  MessageSquareText,
  QrCode,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { HeroPreview } from '@/components/landing/hero-preview';
import { MixedPropertyCalculator } from '@/components/landing/mixed-property-calculator';
import { MwineWordmark } from '@/components/layout/mwine-wordmark';
import {
  PLANS,
  PLATFORM_FEE,
  TRIAL_DAYS,
  formatKwacha,
} from '@/lib/pricing';

const NAV_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#how-it-works', label: 'How it works' },
  { href: '#pricing', label: 'Pricing' },
];

const CAPABILITIES: { icon: LucideIcon; label: string }[] = [
  { icon: Wallet, label: 'Rent tracking' },
  { icon: MessageSquareText, label: 'SMS reminders' },
  { icon: FileText, label: 'Branded invoices' },
  { icon: QrCode, label: 'QR sign-up' },
];

const FEATURE_CARDS: { icon: LucideIcon; title: string; line: string }[] = [
  {
    icon: Wallet,
    title: 'Live rent figures',
    line: 'See paid, pending and overdue balances across every property the moment a payment lands.',
  },
  {
    icon: MessageSquareText,
    title: 'Automated follow-up',
    line: 'Morning SMS and email reminders go out before and on due dates, and stop once rent is recorded.',
  },
  {
    icon: FileText,
    title: 'Invoices and tax records',
    line: 'Send clean PDF invoices in one tap and export monthly income, arrears and ZRA rental tax packs.',
  },
  {
    icon: QrCode,
    title: 'QR sign-up and repairs',
    line: 'Share one code so prospective tenants apply and residents report maintenance straight to your inbox.',
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Add your property',
    body: 'Choose your property type and enter your units — rooms, apartments, houses, shops or offices.',
  },
  {
    step: '02',
    title: 'Invite your tenants',
    body: 'Add tenants directly or share your property QR code so they submit their own details.',
  },
  {
    step: '03',
    title: 'Watch your payments update',
    body: 'Record rent as it arrives while Mwine tracks balances, sends receipts and follows up on arrears.',
  },
];

const TIER_CARDS = [
  {
    key: 'basic',
    name: 'Basic',
    tagline: 'For smaller properties getting organised.',
    priceLabel: `From ${formatKwacha(PLANS[0].bands[0].rate)}/unit`,
    priceDetail: `Plus ${formatKwacha(PLATFORM_FEE)}/mo platform fee`,
    featured: false,
    ctaLabel: 'Start free trial',
    ctaHref: '/signup',
    isExternal: false,
    features: [
      'Live rent and arrears dashboard',
      'Tenant, unit and lease tracking',
      'Branded email invoices and PDF copies',
      'Income, arrears and ZRA rental tax reports',
    ],
  },
  {
    key: 'pro',
    name: 'Pro',
    tagline: 'For owners who want follow-up running on its own.',
    priceLabel: `From ${formatKwacha(PLANS[1].bands[0].rate)}/unit`,
    priceDetail: `Plus ${formatKwacha(PLATFORM_FEE)}/mo platform fee and SMS bundle`,
    featured: true,
    ctaLabel: 'Commit to Mwine',
    ctaHref: '/signup',
    isExternal: false,
    features: [
      'Everything in Basic',
      'Automated SMS and email rent reminders',
      'Instant receipts and lease renewal notices',
      'Property QR codes for applications and repairs',
    ],
  },
  {
    key: 'portfolio',
    name: 'Portfolio',
    tagline: 'For large estates, commercial buildings and teams.',
    priceLabel: 'Talk to us',
    priceDetail: 'Tailored pricing with dedicated setup',
    featured: false,
    ctaLabel: 'Talk to us',
    ctaHref: `mailto:${COMPANY.email}?subject=Mwine%20Portfolio%20enquiry`,
    isExternal: true,
    features: [
      'Everything in Pro',
      'Assisted onboarding and data migration',
      'Custom invoice branding and sender ID',
      'Direct founder support and bespoke setup',
    ],
  },
] as const;

const TRUST_LINES: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: ShieldCheck,
    title: 'Built in Zambia, for owners',
    body: 'Designed for Zambian boarding houses, apartments, houses and commercial complexes, priced in kwacha.',
  },
  {
    icon: LockKeyhole,
    title: 'Careful with your data',
    body: 'Server-checked figures, verified payments, and privacy practices shaped around Zambia’s Data Protection Act.',
  },
  {
    icon: MapPin,
    title: 'Real local support',
    body: 'Direct help from our team in Zambia whenever you need a hand setting up your portfolio.',
  },
];

function StartTrialCta({ className = '' }: { className?: string }) {
  return (
    <Link
      href="/signup"
      className={`inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-brand-orange px-6 font-bold text-brand-navy transition-colors hover:bg-[#FF8A3D] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy focus-visible:ring-offset-2 ${className}`}
    >
      Start free trial
      <ArrowRight className="h-4 w-4" aria-hidden />
    </Link>
  );
}

export function LandingPage() {
  return (
    <>
      {/* 1. Top bar */}
      <header className="sticky top-0 z-40 border-b border-border bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" aria-label="Mwine home" className="flex items-center">
            <MwineWordmark className="h-7 w-auto" />
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-7 text-sm font-semibold md:flex">
            {NAV_LINKS.map((link) => (
              <a key={link.href} href={link.href} className="text-muted-foreground transition-colors hover:text-brand-navy">
                {link.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link href="/login" className="px-2.5 py-2 text-sm font-semibold text-brand-navy hover:text-brand-navy/80">
              Log in
            </Link>
            <Link
              href="/signup"
              className="inline-flex h-10 items-center rounded-md bg-brand-navy px-4 text-sm font-bold text-white transition-colors hover:bg-brand-navy/90"
            >
              Start free trial
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* 2. Hero */}
        <section className="bg-[#F4F6FB]">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-10 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-14 lg:pb-20 lg:pt-16">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[#B8480A]">
                Built in Zambia, for property owners
              </p>
              <h1 className="mt-3 text-4xl font-extrabold leading-[1.06] tracking-tight text-brand-navy sm:text-5xl lg:text-[3.35rem]">
                <span className="block">Ownership.</span>
                <span className="block">Intelligence.</span>
                <span className="block">Control.</span>
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
                Every unit, every tenant and every kwacha in your pocket. See your position at a glance, automate rent
                follow-ups, and run your properties without chasing notebooks.
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                <StartTrialCta />
                <a
                  href="#pricing"
                  className="inline-flex h-12 items-center justify-center rounded-lg border border-border bg-white px-6 font-bold text-brand-navy transition-colors hover:border-brand-navy/40"
                >
                  See pricing
                </a>
              </div>
              <p className="mt-4 text-sm text-muted-foreground">
                {TRIAL_DAYS}-day free trial. No upfront commitment, no automatic charges.
              </p>
            </div>
            <HeroPreview />
          </div>
        </section>

        {/* 3. Capability strip */}
        <section aria-label="Core capabilities" className="border-y border-border bg-white">
          <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-4 px-4 py-5 text-sm font-bold text-brand-navy sm:px-6 lg:grid-cols-4">
            {CAPABILITIES.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-2.5">
                <Icon className="h-5 w-5 shrink-0 text-brand-orange" aria-hidden />
                <span>{label}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* 4. Feature cards */}
        <section id="features" className="scroll-mt-16 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-extrabold tracking-tight text-brand-navy sm:text-4xl">
                Everything a serious owner needs.
              </h2>
              <p className="mt-3 text-lg leading-relaxed text-muted-foreground">
                Built for boarding houses, apartment complexes, houses, shops and offices.
              </p>
            </div>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURE_CARDS.map(({ icon: Icon, title, line }) => (
                <li
                  key={title}
                  className="flex flex-col rounded-xl border border-border bg-[#F4F6FB]/50 p-6"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-navy text-white">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <h3 className="mt-4 text-lg font-bold text-brand-navy">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{line}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 5. How it works */}
        <section id="how-it-works" className="scroll-mt-16 border-y border-border bg-[#F4F6FB]">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-extrabold tracking-tight text-brand-navy sm:text-4xl">
                Up and running in one sitting.
              </h2>
            </div>
            <ol className="mt-8 grid gap-6 md:grid-cols-3">
              {HOW_IT_WORKS.map((item) => (
                <li key={item.step} className="rounded-xl border border-border bg-white p-6">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-brand-orange">Step {item.step}</p>
                  <h3 className="mt-2 text-lg font-bold text-brand-navy">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 6. Pricing */}
        <section id="pricing" className="scroll-mt-16 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-extrabold tracking-tight text-brand-navy sm:text-4xl">
                Clear plans for every portfolio.
              </h2>
              <p className="mt-3 text-lg leading-relaxed text-muted-foreground">
                Start with a {TRIAL_DAYS}-day free trial, or commit straight away. Every plan is priced in kwacha with
                MTN, Airtel and Zamtel mobile money.
              </p>
            </div>

            <div className="mt-8 grid gap-6 lg:grid-cols-3">
              {TIER_CARDS.map((tier) => (
                <div
                  key={tier.key}
                  className={`flex flex-col rounded-2xl border p-6 ${
                    tier.featured
                      ? 'border-brand-navy bg-brand-navy text-white'
                      : 'border-border bg-white text-foreground'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={`text-xl font-extrabold ${tier.featured ? 'text-white' : 'text-brand-navy'}`}>
                      {tier.name}
                    </h3>
                    {tier.featured && (
                      <span className="rounded-full bg-brand-orange px-2.5 py-0.5 text-xs font-bold text-brand-navy">
                        Most chosen
                      </span>
                    )}
                  </div>
                  <p className={`mt-2 text-sm ${tier.featured ? 'text-white/80' : 'text-muted-foreground'}`}>
                    {tier.tagline}
                  </p>
                  <p className={`mt-6 text-3xl font-extrabold tracking-tight ${tier.featured ? 'text-white' : 'text-brand-navy'}`}>
                    {tier.priceLabel}
                  </p>
                  <p className={`mt-1 text-xs ${tier.featured ? 'text-white/75' : 'text-muted-foreground'}`}>
                    {tier.priceDetail}
                  </p>

                  <ul className={`mt-6 flex-1 space-y-2.5 border-t pt-5 text-sm ${tier.featured ? 'border-white/15' : 'border-border'}`}>
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check
                          className={`mt-0.5 h-4 w-4 shrink-0 ${tier.featured ? 'text-brand-orange' : 'text-emerald-600'}`}
                          aria-hidden
                        />
                        <span className={tier.featured ? 'text-white/90' : 'text-foreground'}>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-6 pt-2">
                    {tier.isExternal ? (
                      <a
                        href={tier.ctaHref}
                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-white px-4 text-sm font-bold text-brand-navy transition-colors hover:border-brand-navy/50"
                      >
                        <Mail className="h-4 w-4" aria-hidden />
                        {tier.ctaLabel}
                      </a>
                    ) : (
                      <Link
                        href={tier.ctaHref}
                        className={`inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold transition-colors ${
                          tier.featured
                            ? 'bg-brand-orange text-brand-navy hover:bg-[#FF8A3D]'
                            : 'bg-brand-navy text-white hover:bg-brand-navy/90'
                        }`}
                      >
                        {tier.ctaLabel}
                        <ArrowRight className="h-4 w-4" aria-hidden />
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-10">
              <MixedPropertyCalculator />
            </div>
          </div>
        </section>

        {/* 7. Trust lines */}
        <section className="border-t border-border bg-[#F4F6FB]">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-16">
            <ul className="grid gap-6 md:grid-cols-3">
              {TRUST_LINES.map(({ icon: Icon, title, body }) => (
                <li key={title} className="flex items-start gap-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-white text-brand-navy">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <div>
                    <h3 className="font-bold text-brand-navy">{title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-8 text-sm text-muted-foreground">
              Read how we protect your account and tenant records in our{' '}
              <Link href="/terms" className="font-semibold text-brand-navy underline underline-offset-2">
                Terms of Service
              </Link>{' '}
              and{' '}
              <Link href="/privacy" className="font-semibold text-brand-navy underline underline-offset-2">
                Privacy Policy
              </Link>
              .
            </p>
          </div>
        </section>

        {/* 8. Final call to action */}
        <section className="bg-white px-4 py-14 sm:px-6 lg:py-20">
          <div className="mx-auto max-w-6xl rounded-2xl bg-brand-navy px-6 py-12 text-center text-white sm:py-16">
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
              Ownership. Intelligence. Control.
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-lg text-white/80">
              Put every property in your pocket. Start your {TRIAL_DAYS}-day free trial today.
            </p>
            <StartTrialCta className="mt-7 w-full sm:w-auto" />
          </div>
        </section>
      </main>

      {/* 9. Footer */}
      <footer className="border-t border-border bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <MwineWordmark className="h-6 w-auto" />
            <p className="mt-2 font-medium text-brand-navy">Ownership. Intelligence. Control.</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <a href="#features" className="hover:text-brand-navy">Features</a>
            <a href="#how-it-works" className="hover:text-brand-navy">How it works</a>
            <a href="#pricing" className="hover:text-brand-navy">Pricing</a>
            <Link href="/terms" className="hover:text-brand-navy">Terms</Link>
            <Link href="/privacy" className="hover:text-brand-navy">Privacy</Link>
            <Link href="/refunds" className="hover:text-brand-navy">Refunds</Link>
            <Link href="/login" className="hover:text-brand-navy">Log in</Link>
            <span>© {new Date().getFullYear()} Mwine</span>
          </div>
        </div>
        {/* Supplier details required under Zambia's Electronic Communications and Transactions Act (s63). */}
        <div className="mx-auto max-w-6xl px-4 pb-8 text-xs text-muted-foreground sm:px-6">
          {[`Mwine is run by ${supplierLine()}`, COMPANY.address, COMPANY.phone, COMPANY.email].filter(Boolean).join(' · ')}
        </div>
      </footer>
    </>
  );
}
