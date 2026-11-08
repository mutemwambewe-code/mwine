import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatDocDate } from '@/lib/documents/format';
import type { PublicTrackingView } from '@/lib/qr/public-view';
import type { TicketStatus } from '@/lib/types';
import { PUBLIC_COPY } from './copy';

const STEPS: TicketStatus[] = ['open', 'in_progress', 'resolved'];

/** Reference, category, status and last update: nothing that identifies the reporter. */
export function TrackingStatus({ view }: { view: PublicTrackingView }) {
  const copy = PUBLIC_COPY.tracking;
  const current = STEPS.indexOf(view.status);
  const updated = formatDocDate(view.updatedAt);

  return (
    <div className="space-y-4">
      <header className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-orange-700">{copy.eyebrow}</p>
        <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{copy.reference}</p>
        <h1 className="font-mono text-3xl font-bold tracking-wider text-brand-navy">{view.reference}</h1>
        <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-muted-foreground">{copy.category}</dt>
            <dd className="font-semibold">{view.category}</dd>
          </div>
          {updated && (
            <div>
              <dt className="text-muted-foreground">{copy.updated}</dt>
              <dd className="font-semibold">{updated}</dd>
            </div>
          )}
        </dl>
      </header>

      <ol className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
        {STEPS.map((step, index) => {
          const done = index <= current;
          return (
            <li key={step} className="flex items-center gap-3" aria-current={index === current ? 'step' : undefined}>
              <span
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold',
                  done ? 'border-success bg-success text-success-foreground' : 'border-border text-muted-foreground'
                )}
              >
                {done ? <Check className="h-4 w-4" aria-hidden /> : index + 1}
              </span>
              <span className={done ? 'font-semibold' : 'text-muted-foreground'}>{copy.steps[step]}</span>
            </li>
          );
        })}
      </ol>

      <p className="px-1 text-sm leading-relaxed text-muted-foreground">{copy.help}</p>
    </div>
  );
}
