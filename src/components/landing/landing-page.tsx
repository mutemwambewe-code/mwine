import Image from 'next/image';
import Link from 'next/link';
import { COMPANY, supplierLine } from '@/lib/legal/company';
import {
  ArrowRight,
  BarChart3,
  Calculator,
  Check,
  ChevronDown,
  FileText,
  LockKeyhole,
  MessageSquareText,
  Receipt,
  Smartphone,
  Users,
  Wallet,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { HeroPreview } from '@/components/landing/hero-preview';
import { PricingEstimator } from '@/components/landing/pricing-estimator';
import {
  PLANS,
  PLATFORM_FEE,
  TRIAL_ALLOWANCES,
  TRIAL_DAYS,
  YEARLY_PAID_MONTHS,
  formatKwacha,
} from '@/lib/pricing';

const NAV_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#how-it-works', label: 'How it works' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#faq', label: 'FAQ' },
];

const ASSURANCES: { icon: LucideIcon; text: string }[] = [
  { icon: Wallet, text: 'Billed in kwacha' },
  { icon: Smartphone, text: 'Pay with MTN, Airtel or Zamtel' },
  { icon: Zap, text: 'On your phone and laptop' },
  { icon: LockKeyhole, text: 'No contract, no automatic charges' },
];

const BEFORE_AFTER = [
  {
    before: 'Paging through a notebook to see who has paid',
    after: 'Paid, Pending or Overdue next to every tenant',
  },
  {
    before: 'Calling or texting tenants one at a time',
    after: 'Reminders that go out on their own, with each tenant’s name and balance',
  },
  {
    before: 'Adding up a year of rent by hand',
    after: 'Income and occupancy reports in PDF or Excel',
  },
  {
    before: 'Finding out a lease ended after it ended',
    after: 'Every lease ending in the next 30 days, on your dashboard',
  },
];

const FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Wallet,
    title: 'Rent tracking',
    body: 'Log mobile money, bank and cash payments, and Assetta can send the tenant a receipt. Your dashboard shows who still owes.',
  },
  {
    icon: MessageSquareText,
    title: 'Messages on your terms',
    body: 'Text one tenant, everyone in arrears or a whole property whenever you choose. Save templates and reuse them.',
  },
  {
    icon: FileText,
    title: 'Email invoices',
    body: 'Create polished invoices and send them to one tenant or to all of them in one go.',
  },
  {
    icon: BarChart3,
    title: 'Reports',
    body: 'See finances, occupancy and arrears by property. Download PDF or Excel for your records.',
  },
  {
    icon: Receipt,
    title: 'Utility bills',
    body: 'Keep water, electricity and other bills beside the property they belong to, with due dates.',
  },
  {
    icon: Calculator,
    title: 'Rental tax',
    body: 'See your monthly rental tax from the rent you log, with every due date. Download a return pack, file on TaxOnline, and keep your references together.',
  },
  {
    icon: Zap,
    title: 'Follow-up that runs itself',
    body: 'Every morning, Assetta reminds tenants before rent is due, on the day and if it runs late, then stops the moment you log their payment. It invites renewals before a lease ends, and sends you a briefing of what went out and what needs you.',
  },
];

const STEPS = [
  { title: 'Add your properties', body: 'Enter each property and how many units it has.' },
  { title: 'Add your tenants', body: 'Record their unit, rent and phone number, then log rent as it arrives.' },
  { title: 'Switch on automations', body: 'Assetta follows up on rent every morning, and your dashboard shows who still owes.' },
];

const IN_DEVELOPMENT: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: FileText,
    title: 'ZRA Smart Invoice',
    body: 'Issue fiscal rent invoices from inside Assetta, once our connection is approved by ZRA.',
  },
  {
    icon: Users,
    title: 'Landlord and tenant sides',
    body: 'Separate, connected spaces for managers and tenants, so they can communicate directly.',
  },
  {
    icon: Smartphone,
    title: 'In-app rent payments',
    body: 'Tenants pay rent in the app, and each payment appears on your side.',
  },
];

const FAQS = [
  {
    question: 'Do I need to pay to start?',
    answer: `No. Your ${TRIAL_DAYS}-day free trial needs no payment, only a verified email address. It includes ${TRIAL_ALLOWANCES.sms} SMS and ${TRIAL_ALLOWANCES.email} emails to try with real tenants.`,
  },
  {
    question: 'What happens when my trial ends?',
    answer: 'You choose a plan and pay with mobile money to continue. Nothing is charged automatically, and you approve every payment yourself.',
  },
  {
    question: 'What counts as a unit?',
    answer: 'A unit is one space rented to a separate tenant with its own rent, such as a flat, house, shop or boarding house room. Vacant units count.',
  },
  {
    question: 'What if my portfolio grows?',
    answer: 'Your bill follows the real number of units in your account. Before you add more units than your plan covers, Assetta asks you to make room for them on the Billing page, and any time you have already paid for carries over.',
  },
  {
    question: 'What if I run out of SMS?',
    answer: 'Sending pauses until your allowance refreshes next month, or until you choose a larger bundle.',
  },
  {
    question: 'How is an SMS counted?',
    answer: 'One SMS is up to 160 characters. A longer message counts as two or more, which is how phone networks charge for it.',
  },
  {
    question: 'How does yearly billing work?',
    answer: `You pay for ${YEARLY_PAID_MONTHS} months and use Assetta for 12. Your SMS and emails still refresh every month.`,
  },
  {
    question: 'Does Assetta file my taxes for me?',
    answer: 'Assetta works out your monthly rental tax and prepares a return pack. You file and pay on ZRA TaxOnline, then record your reference in Assetta. Always check the figures against your own records.',
  },
  {
    question: 'Can tenants see my account?',
    answer: 'No. Tenants do not log in or install anything today. They receive your SMS and emails, and your records stay in your account.',
  },
];

function formatBand(from: number, upTo: number) {
  return upTo === Infinity ? `${from}+ units` : `${from} to ${upTo} units`;
}

function PrimaryCta({ className = '' }: { className?: string }) {
  return (
    <Link
      href="/signup"
      className={`inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-brand-orange px-6 font-bold text-brand-navy transition-colors hover:bg-[#FF8A3D] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy focus-visible:ring-offset-2 ${className}`}
    >
      Start {TRIAL_DAYS}-day free trial
      <ArrowRight className="h-4 w-4" aria-hidden />
    </Link>
  );
}

function SectionHeading({ title, body }: { title: string; body?: string }) {
  return (
    <div className="max-w-2xl">
      <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h2>
      {body && <p className="mt-3 text-lg leading-relaxed text-muted-foreground">{body}</p>}
    </div>
  );
}

export function LandingPage() {
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" aria-label="Assetta home">
            <Image src="/login-heading.png" width={128} height={32} alt="Assetta" priority />
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-7 text-sm font-semibold md:flex">
            {NAV_LINKS.map((link) => (
              <a key={link.href} href={link.href} className="text-muted-foreground transition-colors hover:text-foreground">
                {link.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2 sm:gap-4">
            <Link href="/login" className="px-2 py-2 text-sm font-semibold">
              Log in
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-brand-navy px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-brand-navy/90 sm:px-4"
            >
              Start free trial
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="bg-gradient-to-b from-[#F4F6FB] to-white">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-10 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-14 lg:pb-20 lg:pt-16">
            <div>
              <p className="text-sm font-bold uppercase tracking-wider text-[#B8480A]">
                The flagship platform for Zambian property portfolios
              </p>
              <h1 className="mt-3 text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.5rem]">
                <span className="block">Every unit.</span>
                <span className="block">Every tenant.</span>
                <span className="block">Every kwacha.</span>
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
                Assetta brings your whole rental portfolio into one precise view. See who owes rent, let reminders go
                out on their own, and run every property to a higher standard.
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                <PrimaryCta />
                <a
                  href="#pricing"
                  className="inline-flex h-12 items-center justify-center rounded-lg border border-border bg-white px-6 font-bold transition-colors hover:border-foreground/40"
                >
                  Build your plan
                </a>
              </div>
              <p className="mt-4 text-sm text-muted-foreground">
                No payment to start. {formatKwacha(PLATFORM_FEE)} monthly platform fee after your trial, plus your units.
              </p>
            </div>
            <HeroPreview />
          </div>
        </section>

        <section aria-label="How Assetta works with you" className="border-y border-border bg-white">
          <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-x-4 gap-y-4 px-4 py-5 text-sm font-semibold sm:px-6 lg:grid-cols-4">
            {ASSURANCES.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-2.5">
                <Icon className="h-5 w-5 shrink-0 text-brand-orange" aria-hidden />
                {text}
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
          <SectionHeading
            title="A serious portfolio deserves more than a notebook."
            body="Every missed reminder is money that arrives late, or not at all. Assetta keeps the whole picture in front of you."
          />
          <div className="mt-8 overflow-hidden rounded-2xl border border-border">
            <div className="hidden grid-cols-2 border-b border-border bg-muted text-sm font-bold sm:grid">
              <p className="px-5 py-3 text-muted-foreground">Without Assetta</p>
              <p className="px-5 py-3">With Assetta</p>
            </div>
            <ul className="divide-y divide-border">
              {BEFORE_AFTER.map((row) => (
                <li key={row.after} className="grid sm:grid-cols-2">
                  <p className="flex gap-3 px-5 pb-1 pt-4 text-muted-foreground sm:py-4">
                    <X className="mt-0.5 h-5 w-5 shrink-0 text-red-500" aria-hidden />
                    {row.before}
                  </p>
                  <p className="flex gap-3 px-5 pb-4 pt-1 font-semibold sm:py-4">
                    <Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
                    {row.after}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="features" className="scroll-mt-16 bg-[#F4F6FB]">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <SectionHeading title="One platform for the whole job." />
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body }, index) => (
                <li
                  key={title}
                  className={`rounded-2xl border border-border bg-white p-5 ${index === FEATURES.length - 1 ? 'sm:col-span-2 lg:col-span-3' : ''}`}
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-navy text-white">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <h3 className="mt-4 text-lg font-bold">{title}</h3>
                  <p className="mt-1.5 leading-relaxed text-muted-foreground">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="how-it-works" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-14 sm:px-6 lg:py-20">
          <SectionHeading title="Ready in one sitting." />
          <ol className="mt-8 grid gap-6 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="border-t-2 border-brand-orange pt-4">
                <p className="text-sm font-bold text-[#B8480A]">Step {index + 1}</p>
                <h3 className="mt-1 text-lg font-bold">{step.title}</h3>
                <p className="mt-1.5 leading-relaxed text-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="bg-brand-navy text-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Where Assetta is going.</h2>
              <p className="mt-3 text-lg leading-relaxed text-white/80">
                These features are in development and are not available yet. Founding landlords help shape them: tell us
                what your portfolio needs from inside the app, and it goes straight to the people building it.
              </p>
            </div>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {IN_DEVELOPMENT.map(({ icon: Icon, title, body }) => (
                <li key={title} className="rounded-2xl border border-white/15 p-5">
                  <div className="flex items-center justify-between gap-3">
                    <Icon className="h-5 w-5 text-brand-orange" aria-hidden />
                    <span className="rounded-full border border-white/25 px-2.5 py-0.5 text-xs font-semibold text-white/90">
                      In development
                    </span>
                  </div>
                  <h3 className="mt-4 font-bold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-white/80">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="pricing" className="scroll-mt-16 bg-[#F4F6FB]">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <SectionHeading
              title="Priced to your portfolio."
              body={`One platform fee of ${formatKwacha(PLATFORM_FEE)} a month, a rate for each unit you manage, and SMS as you need it. Your rate per unit falls as your portfolio grows.`}
            />
            <div className="mt-8">
              <PricingEstimator />
            </div>
            <div className="mt-6 overflow-x-auto rounded-2xl border border-border bg-white">
              <table className="w-full min-w-[34rem] text-left text-sm">
                <caption className="sr-only">Monthly rate per unit, by plan and portfolio size</caption>
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className="px-5 py-3 font-bold">Rate per unit, per month</th>
                    {PLANS[0].bands.map((band, index) => (
                      <th key={band.upTo} scope="col" className="px-5 py-3 font-semibold text-muted-foreground">
                        {formatBand(index === 0 ? 1 : PLANS[0].bands[index - 1].upTo + 1, band.upTo)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {PLANS.map((plan) => (
                    <tr key={plan.key}>
                      <th scope="row" className="px-5 py-3 font-bold">{plan.name}</th>
                      {plan.bands.map((band) => (
                        <td key={band.upTo} className="px-5 py-3">{formatKwacha(band.rate)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-3xl scroll-mt-16 px-4 py-14 sm:px-6 lg:py-20">
          <SectionHeading title="Questions landlords ask." />
          <div className="mt-6 divide-y divide-border border-y border-border">
            {FAQS.map((faq) => (
              <details key={faq.question} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-bold [&::-webkit-details-marker]:hidden">
                  {faq.question}
                  <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <p className="pb-5 leading-relaxed text-muted-foreground">{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="px-4 pb-14 sm:px-6 lg:pb-20">
          <div className="mx-auto max-w-6xl rounded-2xl bg-brand-navy px-6 py-12 text-center text-white sm:py-16">
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Run your portfolio at its best.</h2>
            <p className="mx-auto mt-3 max-w-xl text-lg text-white/80">
              Try Assetta for {TRIAL_DAYS} days. No payment, no contract.
            </p>
            <PrimaryCta className="mt-7 w-full sm:w-auto" />
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <Image src="/login-heading.png" width={96} height={24} alt="Assetta" />
            <p className="mt-2">Your assets - optimized.</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <a href="#pricing" className="hover:text-foreground">Pricing</a>
            <a href="#faq" className="hover:text-foreground">FAQ</a>
            <a href="/terms" className="hover:text-foreground">Terms</a>
            <a href="/privacy" className="hover:text-foreground">Privacy</a>
            <Link href="/login" className="hover:text-foreground">Log in</Link>
            <span>© {new Date().getFullYear()} Assetta</span>
          </div>
        </div>
        {/* Supplier details the Electronic Communications and Transactions Act requires (s63). */}
        <div className="mx-auto max-w-6xl px-4 pb-8 text-xs text-muted-foreground sm:px-6">
          {[`Assetta is run by ${supplierLine()}`, COMPANY.address, COMPANY.phone, COMPANY.email].filter(Boolean).join(' · ')}
        </div>
      </footer>
    </>
  );
}
