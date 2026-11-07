import type { Metadata } from 'next';
import { LegalArticle, LegalList, LegalSection, LegalTable } from '@/components/public/legal-article';
import { COMPANY, LEGAL_EFFECTIVE_DATE } from '@/lib/legal/company';
import { TRIAL_DAYS, YEARLY_PAID_MONTHS } from '@/lib/pricing';
import { SUBSCRIPTION_GRACE_DAYS } from '@/lib/subscription-access';

// The Terms of Service and Data Processing Terms. Their source is the legal pack
// drafted for review against Zambian law; change the two together. Nothing here
// may disclaim a consumer's legal rights (Competition and Consumer Protection
// Act, s48 as amended in 2023, which covers platforms).

export const metadata: Metadata = {
  title: 'Terms of Service · Assetta',
  description: 'The agreement between Assetta and the landlords and property managers who use it.',
};

const ECTA = 'Electronic Communications and Transactions Act, 2021';
const CCPA = 'Competition and Consumer Protection Act, 2010';
const DPA = 'Data Protection Act, 2021';

const mail = (
  <a href={`mailto:${COMPANY.email}`} className="font-semibold text-brand-navy underline underline-offset-2">
    {COMPANY.email}
  </a>
);

function supplierRows(): string[][] {
  const rows: [string, string][] = [
    ['Supplier', [COMPANY.legalName || COMPANY.tradingName, COMPANY.legalStatus].filter(Boolean).join(', ')],
    ['Registration', COMPANY.registrationNumber ? `PACRA number ${COMPANY.registrationNumber}, registered in Zambia` : ''],
    ['Office bearers', COMPANY.officeBearers.join(', ')],
    ['Address for notices and legal service', COMPANY.address],
    ['Phone', COMPANY.phone],
    ['Email', COMPANY.email],
    ['Website', COMPANY.website],
  ];
  return rows.filter(([, value]) => value);
}

const vatLine =
  COMPANY.vatRegistered === true
    ? ' Prices include VAT.'
    : COMPANY.vatRegistered === false
      ? ' No VAT is charged, because the supplier is not registered for VAT.'
      : '';

export default function TermsPage() {
  return (
    <LegalArticle eyebrow="Terms" title="Terms of Service" effective={LEGAL_EFFECTIVE_DATE}>
      <p>
        These Terms are the agreement between Assetta and the landlords and property managers who open an account. You accept
        them by ticking the box at sign-up, and electronic acceptance forms a binding contract under the {ECTA}.
      </p>

      <LegalSection title="1. Supplier details">
        <LegalTable head={['Item', 'Detail']} rows={supplierRows()} />
      </LegalSection>

      <LegalSection title="2. The service">
        <p>
          Assetta is software for running rental property: properties and units, tenants, rent records, invoices, reminders by
          SMS and email, reports, a rental tax calculator and, on some plans, QR codes for applications and repair reports.
          Assetta is a tool. It does not collect or hold rent, act as your agent, or give legal, tax or financial advice.
        </p>
      </LegalSection>

      <LegalSection title="3. Your account">
        <p>
          You must be 18 or over and give accurate details. Keep your password private, and tell us at once if you think someone
          else has used your account. You are responsible for what happens in your account.
        </p>
      </LegalSection>

      <LegalSection title="4. Free trial">
        <p>
          New accounts get one free trial of {TRIAL_DAYS} days after verifying their email, with the features and allowances
          described on the pricing page. When it ends, you choose a plan to continue. No payment is taken during the trial.
        </p>
      </LegalSection>

      <LegalSection title="5. Plans and prices">
        <p>
          The price is a monthly platform fee plus a fee for each unit in your account, with optional SMS and email bundles. A
          yearly plan costs {YEARLY_PAID_MONTHS} months&apos; fees for twelve months. The full price, including any taxes, is
          shown before you pay.{vatLine}
        </p>
        <p>
          You pay in advance for each period by mobile money through Lenco. Plans do not renew automatically. Access continues
          for {SUBSCRIPTION_GRACE_DAYS} days after a period ends, to allow for payment delays, and then pauses until you pay. Your
          data is kept while access is paused.
        </p>
        <p>
          The unit count is the number of units in your account. If it grows beyond what you paid for, sending messages pauses
          until your plan covers it. We may change prices with at least 30 days&apos; notice; a change applies from your next
          period.
        </p>
      </LegalSection>

      <LegalSection title="6. Cancelling and refunds">
        <p>
          You may cancel any payment within 7 days of making it, without giving a reason, and we will refund it in full within 30
          days ({ECTA}, s66). After 7 days, we do not refund the rest of a period, except where we charged you in error or where
          the law requires it.
        </p>
        <p>
          If a feature does not work as described and we cannot fix it, we will refund what you paid for it or put it right within
          14 days ({CCPA}, s49).
        </p>
      </LegalSection>

      <LegalSection title="7. Your data and your tenants' data">
        <p>Your data belongs to you. You can download it at any time under Settings, Your data.</p>
        <p>
          For your tenants&apos;, applicants&apos; and reporters&apos; details, you are the data controller and Assetta is your data
          processor. The Data Processing Terms below form part of these Terms. You are responsible for having a lawful basis,
          usually the lease and the tenant&apos;s consent, to keep their details in Assetta and to message them.
        </p>
        <p>
          When you close your account, we keep your data for one year, as section 51 of the {DPA} requires, and then delete it.
          If you ask us to erase it sooner, we will, unless a law requires us to keep it.
        </p>
      </LegalSection>

      <LegalSection title="8. Using Assetta lawfully">
        <p>You must not use Assetta to:</p>
        <LegalList
          items={[
            `message anyone who has not agreed to hear from you, or send marketing without the opt-in and opt-out that the ${ECTA} requires (ss64 and 65);`,
            'harass, threaten or pressure tenants;',
            'treat applicants unfairly on grounds the law protects;',
            'store sensitive personal data, such as health, religion, ethnicity or marital status;',
            'break any law, including the landlord and tenant laws and the 2025 cyber laws;',
            "probe, overload or get around Assetta's security.",
          ]}
        />
        <p>
          We may pause sending or suspend an account that breaks this section. We will tell you why and give you a chance to
          respond, unless the harm is serious and immediate.
        </p>
      </LegalSection>

      <LegalSection title="9. Our responsibilities">
        <p>
          We provide Assetta with reasonable skill and care, keep it secure, and work to keep it available. It relies on providers
          such as Google, Vercel, Lenco, Africa&apos;s Talking and Resend, and planned maintenance or their outages may interrupt
          it. We will tell you about planned interruptions where we can.
        </p>
        <p>
          The rental tax calculator and reports work from the figures you enter. Check them against your records before you file,
          as you remain responsible for your own tax returns.
        </p>
      </LegalSection>

      <LegalSection title="10. Liability">
        <p>
          If we break these Terms or are negligent, we are liable for the loss this causes you, up to the fees you paid us in the
          12 months before the claim. We are not liable for loss we could not reasonably foresee.
        </p>
        <p>
          Nothing in these Terms limits liability for fraud, death or personal injury, or takes away any right you have under
          Zambian law that cannot be excluded. That includes your rights under the {CCPA} and Part VIII of the {ECTA} (s69).
        </p>
      </LegalSection>

      <LegalSection title="11. Ending the agreement">
        <p>
          You can stop using Assetta at any time, and plans end at the end of the period you paid for. We may end the agreement
          with 30 days&apos; notice, and at once for serious breach of section 8. If we end it without cause, we refund the unused
          part of your period.
        </p>
      </LegalSection>

      <LegalSection title="12. Changes to these Terms">
        <p>
          We will give at least 30 days&apos; notice of a change that matters to you, by email and in the app. If you do not accept
          it, you may cancel before it takes effect and we will refund the unused part of your period.
        </p>
      </LegalSection>

      <LegalSection title="13. Complaints and disputes">
        <p>
          Tell us first at {mail}, and we will reply within 14 days. You may also complain to the Zambia Information and
          Communications Technology Authority ({ECTA}, s70), the Competition and Consumer Protection Commission ({CCPA}, s54), or
          the Data Protection Commissioner ({DPA}, s68).
        </p>
        <p>These Terms are governed by the laws of Zambia, and the courts of Zambia have jurisdiction.</p>
      </LegalSection>

      <LegalSection title="Schedule: Data Processing Terms">
        <p>
          These terms are the contract that section 52(3) of the {DPA} requires between you, the landlord or manager (the data
          controller), and Assetta (the data processor).
        </p>
        <LegalTable
          head={['Item the Act requires', 'What applies']}
          rows={[
            [
              'Subject matter and duration',
              'The personal data of your tenants, applicants and reporters, while your account is open and for the retention period in clause 9',
            ],
            [
              'Nature and purpose',
              'Storing, organising and showing it to you; sending the messages, invoices, receipts and documents you choose; matching QR reports to tenants; backups. Only to provide Assetta to you.',
            ],
            [
              'Types of personal data',
              'Names, phone numbers, email addresses, units, rents, lease dates, payment records, invoice and message contents, photos, application details and repair reports',
            ],
            ['Categories of data subjects', 'Tenants, rental applicants, people reporting problems, and other contacts you add, such as vendors'],
          ]}
        />
        <LegalList
          ordered
          items={[
            <>
              <strong>Your instructions.</strong> Assetta processes the data only to carry out your instructions, which are the
              features and settings you use in Assetta and these terms. If a law requires other processing, we will tell you first
              unless the law forbids it.
            </>,
            <>
              <strong>Your duties.</strong> You are responsible for having a lawful basis, usually the lease and the tenant&apos;s
              consent, and for telling people how their details are used (s64).
            </>,
            <>
              <strong>Confidentiality.</strong> Only people who need the data to run, secure or support Assetta can reach it, and
              they are bound to keep it confidential.
            </>,
            <>
              <strong>Security.</strong> Assetta keeps the technical and organisational measures described in the Privacy Policy
              and reviews them regularly (s47).
            </>,
            <>
              <strong>Sub-processors.</strong> You give general written authorisation for the providers listed in the Privacy
              Policy (s52(1)). We will email you at least 30 days before adding or replacing one (s52(2)). If you object and we
              cannot resolve it, you may cancel and we will refund the unused part of your period. We bind each sub-processor to
              obligations equal to these, and remain responsible for them.
            </>,
            <>
              <strong>Helping you.</strong> Assetta gives you tools to view, correct, export and delete records. We help you
              answer requests from tenants and applicants exercising their rights (ss58 to 65), and with any impact assessment or
              breach notice.
            </>,
            <>
              <strong>Breaches.</strong> We will tell you of a breach affecting your data as soon as practicable, and within 12
              hours of becoming aware of it, so you can meet your own 24-hour duty to the Commissioner (s49).
            </>,
            <>
              <strong>Transfers outside Zambia.</strong> The data is stored in the United States by Google and Vercel. You
              authorise these transfers, which we make only as section 71 allows, with the data subject&apos;s consent. You must
              not enter sensitive personal data, which must stay in Zambia (s70(3)).
            </>,
            <>
              <strong>Retention and deletion.</strong> While your account is open, you decide what to keep and delete. When it
              closes, we keep the data for one year as section 51 requires and then delete it, unless you ask for earlier deletion
              or a law requires us to keep it.
            </>,
            <>
              <strong>Records and audits.</strong> Assetta keeps records of its processing and of any disclosures (ss45 and 51(2)).
              On reasonable notice, we will give you the information you need to check that we meet these terms.
            </>,
            <>
              <strong>Liability.</strong> Section 10 of these Terms applies.
            </>,
          ]}
        />
      </LegalSection>
    </LegalArticle>
  );
}
