import { QrCode, TriangleAlert } from 'lucide-react';
import { displayPhone } from '@/lib/phone';
import { PUBLIC_COPY } from './copy';
import type { PublicProperty } from '@/lib/qr/public-view';

/**
 * The one page for every inactive code or link: missing, malformed, revoked,
 * expired or paused all look the same, so the page gives nothing away.
 */
export function InactiveNotice({ kind }: { kind: 'code' | 'link' }) {
  const copy = kind === 'code' ? PUBLIC_COPY.inactiveCode : PUBLIC_COPY.inactiveLink;
  return (
    <section className="rounded-2xl border border-border bg-card px-6 py-12 text-center shadow-sm">
      <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <QrCode className="h-6 w-6 text-muted-foreground" aria-hidden />
      </div>
      <h1 className="text-xl font-bold text-brand-navy">{copy.title}</h1>
      <p className="mt-2 text-muted-foreground">{copy.body}</p>
    </section>
  );
}

/** The property's name, shown prominently so people know they are in the right place. */
export function PropertyHeading({ eyebrow, property }: { eyebrow: string; property: PublicProperty }) {
  const details = [property.location, property.type].filter(Boolean).join(' · ');
  return (
    <header className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      {/* A darker orange than the brand's, so small text keeps a 4.5:1 contrast. */}
      <p className="text-xs font-bold uppercase tracking-[0.12em] text-orange-700">{eyebrow}</p>
      <h1 className="mt-1.5 text-2xl font-bold leading-tight text-brand-navy">{property.name}</h1>
      {details && <p className="mt-1 text-sm text-muted-foreground">{details}</p>}
    </header>
  );
}

/** Says plainly that the form is not watched live, and where to go in an emergency. */
export function EmergencyNotice({ phone }: { phone: string | null }) {
  return (
    <aside role="note" className="flex gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 p-4 text-sm text-amber-950">
      <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden />
      <div>
        <p className="font-bold">{PUBLIC_COPY.report.emergencyTitle}</p>
        <p className="mt-1 leading-relaxed">{PUBLIC_COPY.report.emergencyBody}</p>
        {phone && (
          <p className="mt-2">
            {PUBLIC_COPY.reportForm.emergencyCall}:{' '}
            <a href={`tel:${phone}`} className="whitespace-nowrap font-bold underline underline-offset-2">
              {displayPhone(phone)}
            </a>
          </p>
        )}
      </div>
    </aside>
  );
}
