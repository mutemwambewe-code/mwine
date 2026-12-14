import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalArticle, LegalList, LegalSection } from '@/components/public/legal-article';
import { COMPANY, LEGAL_EFFECTIVE_DATE, supplierLine } from '@/lib/legal/company';
import { TRIAL_DAYS } from '@/lib/pricing';
import { SUBSCRIPTION_GRACE_DAYS } from '@/lib/subscription-access';

export const metadata: Metadata = {
  title: 'Refund & Cancellation Policy · Mwine',
  description: 'How free trials, plan changes, cancellations, refunds and data exports work on Mwine.',
};

const mail = (
  <a href={`mailto:${COMPANY.email}`} className="font-semibold text-brand-navy underline underline-offset-2">
    {COMPANY.email}
  </a>
);

export default function RefundsPage() {
  return (
    <LegalArticle eyebrow="Billing policy" title="Refund & Cancellation Policy" effective={LEGAL_EFFECTIVE_DATE}>
      <p>
        This policy explains how free trials, plan changes, cancellations, refunds and data exports work for Mwine
        (operated by {supplierLine()}). It sits alongside our{' '}
        <Link href="/terms" className="font-semibold text-brand-navy underline underline-offset-2">
          Terms of Service
        </Link>{' '}
        and{' '}
        <Link href="/privacy" className="font-semibold text-brand-navy underline underline-offset-2">
          Privacy Policy
        </Link>
        . Nothing in this policy limits rights you hold under Zambian consumer law.
      </p>

      <LegalSection title="1. Free trial">
        <p>
          Every new account starts with a {TRIAL_DAYS}-day free trial with no upfront charge and no automatic renewal.
          You can stop using Mwine at any time during the trial without paying anything. If you choose a plan while
          more than one day remains in your trial, the remaining trial days carry over on top of your paid period.
        </p>
      </LegalSection>

      <LegalSection title="2. Monthly plans">
        <p>
          Mwine plans do not charge you automatically. You may stop renewing a monthly plan at any time, and your
          account keeps full access until the end of the period you already paid for. After the statutory 7-day
          cooling-off window under Zambia&apos;s Electronic Communications and Transactions Act, 2021 (section 66),
          monthly plan periods are not partially refunded.
        </p>
      </LegalSection>

      <LegalSection title="3. Yearly plans">
        <p>
          If you choose a yearly plan, you may request a full refund within 7 days of paying. After 7 days, yearly
          plans are non-refundable and your account continues with full access until the end of the paid year.
        </p>
      </LegalSection>

      <LegalSection title="4. Plan changes">
        <LegalList
          items={[
            'Growing your plan: moving to a higher plan or adding units takes effect straight away, with any difference prorated in whole ngwee for the remaining days of your current period.',
            'Moving to a lower plan: downgrades take effect at your next billing date so you keep everything you already paid for until then. If your account holds more units than the lower plan covers, remove the extra units first.',
            'Renewing early: renewing before your current period ends adds the new period onto your existing end date so no paid days are lost.',
          ]}
        />
      </LegalSection>

      <LegalSection title="5. Billing errors and how refunds are issued">
        <p>
          Duplicate charges or billing errors are refunded in full. To request a refund or report a billing issue, email{' '}
          {mail} with your account email and payment reference. Refunds are returned to your original payment method
          where supported, or issued directly by our team and recorded against your account.
        </p>
      </LegalSection>

      <LegalSection title="6. After cancellation, grace period and your data">
        <LegalList
          items={[
            `Grace period: when a trial or paid period ends, your account keeps a ${SUBSCRIPTION_GRACE_DAYS}-day grace period to allow for mobile money delays.`,
            'Limited mode: after the grace period, automated reminders, SMS, email sends and document generation pause, while your records stay intact.',
            'Export anytime: you can export your properties, tenants, payments and records from Settings > Your data on every plan, including during limited mode.',
            'Deletion and legal retention: if you cancel and request account deletion (or leave an account cancelled without renewing), we send a reminder to export your records before deleting your account data. Anonymised payment records required for tax law and records subject to statutory retention under Zambia’s Data Protection Act, 2021 are retained only as required by law.',
          ]}
        />
      </LegalSection>
    </LegalArticle>
  );
}
