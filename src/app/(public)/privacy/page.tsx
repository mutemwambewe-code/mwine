import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// Plain-language notice for the public QR code forms. Awaiting the owner's legal
// review against Zambia's Data Protection Act, No. 3 of 2021. It must not claim
// compliance. Keep it in step with what the forms actually collect and keep.

export const metadata: Metadata = {
  title: 'Privacy · Assetta',
  description: "How Assetta handles the details you send through a property's QR code.",
};

const UPDATED = '7 November 2026';
const CONTACT = 'mutemwa@assetta.site';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold text-brand-navy">{title}</h2>
      {children}
    </section>
  );
}

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-2 pl-5 marker:text-muted-foreground">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

export default function PrivacyPage() {
  return (
    <article className="space-y-8 rounded-2xl border border-border bg-card p-6 leading-relaxed shadow-sm sm:p-8">
      <header className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-orange-700">Privacy</p>
        <h1 className="text-2xl font-bold leading-tight text-brand-navy">How we handle the details you send through a property&apos;s QR code</h1>
        <p className="text-sm text-muted-foreground">Last updated {UPDATED}</p>
      </header>

      <Section title="Who we are">
        <p>
          Assetta is property management software used by landlords and property managers in Zambia. When you scan a QR
          code at a property and send a form, your details go to that property&apos;s manager through Assetta. The manager
          decides how to use them. Assetta stores and delivers them on the manager&apos;s behalf.
        </p>
      </Section>

      <Section title="What we collect">
        <p>
          <strong>If you apply to rent:</strong> your name, phone number, email address if you give one, the unit or kind
          of room you want, when you would like to move in, how many people would live there, any message you write, and
          when you agreed to send it.
        </p>
        <p>
          <strong>If you report a problem:</strong> whether it is a repair or a complaint, its category and urgency, your
          unit, what you write, any photos you add, your name and your phone number.
        </p>
        <p>We do not ask for your NRC, passport, payslips or bank details on these forms.</p>
        <p>
          <strong>To keep the forms safe:</strong> Cloudflare Turnstile checks that a person, not a program, is sending
          the form. We also keep a scrambled code made from your internet address for a short time, to limit how many
          forms one connection can send. We do not store the address itself. Counting how often a code is scanned records
          nothing about who scanned it.
        </p>
      </Section>

      <Section title="Why we use it">
        <List
          items={[
            'To pass your application or report to the property manager.',
            "To check whether a reporter's phone number belongs to a tenant at that property, so the manager can tell residents' reports apart. The form shows the same message either way.",
            'To give you a reference and, for reports, a private link to check progress.',
            'To stop the forms being misused.',
          ]}
        />
      </Section>

      <Section title="Who can see it">
        <List
          items={[
            "The property's manager.",
            "Assetta's team, only when needed to run, secure or support the service.",
            'The companies that host and deliver the service for us: Google (Firebase) stores the information, Vercel runs the website, Cloudflare checks forms for spam, and Resend and Africa’s Talking send email and text alerts to the manager. They use it only to provide those services.',
          ]}
        />
        <p>We do not sell your details or use them for advertising.</p>
      </Section>

      <Section title="How long we keep it">
        <List
          items={[
            'Applications are deleted automatically 180 days after they arrive, or sooner if the manager deletes them.',
            "Reports stay in the manager's records as part of the property's repair history, until the manager deletes them.",
            'Tracking links stop working a year after the report is sent.',
            'Anti-spam records are deleted within a few days.',
          ]}
        />
      </Section>

      <Section title="Your choices">
        <p>
          You can ask the property manager to show you, correct or delete your details. You can also write to us at{' '}
          <a href={`mailto:${CONTACT}`} className="font-semibold text-brand-navy underline underline-offset-2">
            {CONTACT}
          </a>{' '}
          and we will help, including passing your request to the manager.
        </p>
      </Section>

      <Section title="Changes">
        <p>If we change how we handle these details, we will update this page and the date at the top.</p>
      </Section>
    </article>
  );
}
