import type { Metadata } from 'next';
import { LegalArticle, LegalList, LegalSection, LegalTable } from '@/components/public/legal-article';
import { COMPANY, LEGAL_EFFECTIVE_DATE, supplierLine } from '@/lib/legal/company';

// The Privacy Policy. Its source is the legal pack drafted for review against
// the Data Protection Act No. 3 of 2021; change the two together. It must not
// claim compliance, and section numbers refer to that Act unless stated.

export const metadata: Metadata = {
  title: 'Privacy Policy · Assetta',
  description: 'How Assetta handles the personal data of landlords, tenants and applicants.',
};

const mail = (
  <a href={`mailto:${COMPANY.email}`} className="font-semibold text-brand-navy underline underline-offset-2">
    {COMPANY.email}
  </a>
);

export default function PrivacyPage() {
  return (
    <LegalArticle eyebrow="Privacy" title="Privacy Policy" effective={LEGAL_EFFECTIVE_DATE}>
      <p>
        Assetta holds personal data in two roles. It is the data controller for its customers&apos; accounts and billing, and a
        data processor for the tenant and applicant details that landlords keep in it.
        {COMPANY.odpcRegistration && ` Assetta is registered with the Data Protection Commissioner as ${COMPANY.odpcRegistration}.`}
      </p>

      <LegalSection title="Who we are">
        <p>
          Assetta is run by {supplierLine()}
          {COMPANY.address && `, of ${COMPANY.address}`}. You can reach us at {mail}
          {COMPANY.phone && ` or ${COMPANY.phone}`}.{' '}
          {COMPANY.dataProtectionOfficer
            ? `Our data protection officer is ${COMPANY.dataProtectionOfficer}, at the same address.`
            : 'Our data protection officer can be reached at the same address.'}
        </p>
      </LegalSection>

      <LegalSection title="Our two roles">
        <LegalList
          items={[
            <>
              <strong>Controller.</strong> We decide how account holders&apos; details are used: landlords&apos; and managers&apos;
              accounts, billing, support and the website.
            </>,
            <>
              <strong>Processor.</strong> A landlord or manager decides how their tenants&apos;, applicants&apos; and reporters&apos;
              details are used, including details people send through the landlord&apos;s QR codes. We act only on the
              landlord&apos;s instructions, under the Data Processing Terms. Questions about those details go to the landlord
              first, and we help them answer.
            </>,
          ]}
        />
      </LegalSection>

      <LegalSection title="What we hold, why, and for how long">
        <LegalTable
          head={['Whose data', 'What we hold', 'Why', 'Lawful ground', 'How long']}
          rows={[
            [
              'Account holders',
              'Name, email, phone, business details, TPIN if entered, and the rent payment details shown on invoices. Google handles passwords; we never see them.',
              'To run your account and send what you ask us to send',
              'Your contract with us, and your consent at sign-up',
              'While your account is open, then at least one year (s51)',
            ],
            [
              'Subscription payments',
              'Plan, amount, payment reference and status. Lenco handles the mobile money details.',
              'Billing, receipts and preventing fraud',
              'Contract; tax and accounting law',
              'As the tax laws require',
            ],
            [
              'Tenants (as processor)',
              'Name, phone, email, unit, rent, lease dates, payments, invoices, messages sent, and an optional photo',
              'So the landlord can run the tenancy and send reminders, invoices and receipts',
              "The landlord's ground: the lease and the tenant's consent",
              'As the landlord decides, and at least one year after the tenancy ends',
            ],
            [
              'Rental applicants (as processor)',
              'Name, phone, email if given, the unit wanted, move-in date, number of occupants, message, and when consent was given',
              'To pass the application to the landlord',
              'Consent given on the form',
              'Deleted 18 months after it arrives, or sooner by the landlord',
            ],
            [
              'People reporting a problem (as processor)',
              'Repair or complaint, category, urgency, unit, description, photos, name and phone',
              'To pass the report to the landlord, check whether the phone belongs to a tenant there, and show its progress',
              'Consent given on the form',
              "In the landlord's repair records until they delete it",
            ],
            [
              'Website visitors',
              'A scrambled form of the internet address, and a bot check by Cloudflare Turnstile',
              'To stop the forms being misused',
              'Our legitimate interest in security',
              'A short time',
            ],
          ]}
        />
        <p>
          We never collect sensitive personal data as the Act defines it, such as race, marital status, sex, religion or health.
          Forms in Assetta do not ask for NRC, passport, payslip or bank details.
        </p>
      </LegalSection>

      <LegalSection title="Consent">
        <p>
          We ask for your consent at sign-up and on every public form, and we keep a record of it. You can withdraw consent at any
          time by writing to {mail} (s15(6)). Withdrawal does not undo what was lawfully done before, and we may then be unable to
          provide the service.
        </p>
      </LegalSection>

      <LegalSection title="Who receives it">
        <p>
          We do not sell personal data or use it for advertising. We share it only with the landlord it belongs to, with the
          providers below, and where a law requires it, such as to prevent or investigate an offence (s53(4)).
        </p>
        <LegalTable
          head={['Provider', 'What it does for us', 'Where it processes data']}
          rows={[
            ['Google (Firebase)', 'Sign-in and the database', 'United States'],
            ['Vercel', 'Runs the website and servers', 'United States'],
            ['Resend', 'Sends email', 'Outside Zambia'],
            ["Africa's Talking", 'Sends SMS', 'Outside Zambia'],
            ['Lenco', 'Processes subscription payments', 'Outside Zambia'],
            ['Cloudflare', 'Checks public forms for bots', 'Its global network'],
          ]}
        />
      </LegalSection>

      <LegalSection title="Storage outside Zambia">
        <p>
          Assetta&apos;s data is stored in the United States. The Act requires personal data to be stored in Zambia unless section 71
          allows a transfer, and we store personal data outside Zambia only with your consent
          {COMPANY.transferAuthorisation && ` and under the Data Protection Commissioner's authorisation ${COMPANY.transferAuthorisation}`}.
          Sensitive personal data must stay in Zambia, and we hold none.
        </p>
      </LegalSection>

      <LegalSection title="How we protect it">
        <p>
          All traffic is encrypted, and Google encrypts the stored data. Each account can reach only its own records, and our
          servers check who is asking on every request. Public forms have rate limits and bot checks. Our staff open account data
          only when needed to run, secure or support the service.
        </p>
        <p>
          If a breach affects your data, we tell the Data Protection Commissioner within 24 hours and tell you as soon as
          practicable (s49).
        </p>
      </LegalSection>

      <LegalSection title="Your rights">
        <p>Under Part IX of the Act you can:</p>
        <LegalList
          items={[
            'confirm whether we hold your data, and get a copy of it, free the first time and in an electronic format (s58);',
            'learn who has received it (s58(3));',
            'have it corrected or completed (s59);',
            'have it erased when it is no longer needed, or when you withdraw consent and no other ground applies (s60);',
            'object to its use, including for marketing (s61);',
            'restrict its use while a dispute is settled (s63);',
            'receive it in a machine-readable format, or have it sent to another provider (s65).',
          ]}
        />
        <p>
          Assetta makes no decisions about you by automated means alone (s62). Account holders can download their data and ask
          for their account to be deleted under Settings, Your data. Anyone else can write to {mail}; tenants and applicants
          should also contact their landlord. We reply as soon as practicable and within 30 days.
        </p>
        <p>
          You can complain to the Data Protection Commissioner (s68), and appeal the Commissioner&apos;s decision to the High Court
          within 30 days (s69).
        </p>
      </LegalSection>

      <LegalSection title="Messages">
        <p>
          Reminders, invoices and receipts that landlords send through Assetta are service messages about a tenancy. Each email
          says who keeps the tenant&apos;s details and what they can ask for, and a tenant&apos;s first SMS links to this page.
          Assetta sends no marketing without consent, and every marketing message would carry a way to opt out (Electronic
          Communications and Transactions Act, 2021, ss64 and 65).
        </p>
        <p>
          A landlord can also send a message on WhatsApp. Assetta then opens WhatsApp on the landlord&apos;s own phone or computer
          with the message written, the landlord sends it, and WhatsApp&apos;s own terms apply. Assetta keeps a copy in the
          landlord&apos;s message log, marked as opened in WhatsApp, because it cannot see whether the message was sent.
        </p>
      </LegalSection>

      <LegalSection title="Children">
        <p>
          Assetta is for adults. Accounts and forms are for people aged 18 or over, and we do not knowingly hold a child&apos;s
          data. The Act requires a parent&apos;s or guardian&apos;s consent for that (s17).
        </p>
      </LegalSection>

      <LegalSection title="Device storage">
        <p>
          Assetta keeps a few items in your browser: your sign-in, display theme, sidebar state, whether you have seen the
          tutorial, the install suggestion and the feedback prompt, and the plan you were choosing. So that Assetta keeps working
          without a signal, it also keeps a copy of your recent records on your device, and deletes it when you sign out. On a
          shared computer, always sign out.
        </p>
        <p>
          Public forms keep what you type in that browser tab until you send it or close the tab, so a dropped connection loses
          nothing. We use no advertising or analytics trackers.
        </p>
      </LegalSection>

      <LegalSection title="Changes">
        <p>
          We will post any change here with a new effective date, and ask account holders to accept important changes before they
          take effect.
        </p>
      </LegalSection>
    </LegalArticle>
  );
}
