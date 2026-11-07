import type { PublicReportView } from '@/lib/qr/public-view';
import { PUBLIC_COPY } from './copy';
import { EmergencyNotice, FormPlaceholder, PropertyHeading } from './notices';

/** For residents reporting a repair or a complaint. */
export function ReportPage({ view }: { view: PublicReportView }) {
  return (
    <div className="space-y-4">
      <PropertyHeading eyebrow={PUBLIC_COPY.report.eyebrow} property={view.property} />
      <p className="px-1 text-sm leading-relaxed text-muted-foreground">{PUBLIC_COPY.report.intro}</p>
      <EmergencyNotice />
      <FormPlaceholder />
    </div>
  );
}
