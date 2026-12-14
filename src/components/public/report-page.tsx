import type { PublicReportView } from '@/lib/qr/public-view';
import { PUBLIC_COPY } from './copy';
import { EmergencyNotice, PropertyHeading } from './notices';
import { ReportForm } from './report-form';

type Props = { view: PublicReportView; check: 'on' | 'off' | 'unavailable'; siteKey: string | null };

/** For residents reporting a repair or a complaint. */
export function ReportPage({ view, check, siteKey }: Props) {
  return (
    <div className="space-y-4">
      <PropertyHeading eyebrow={PUBLIC_COPY.report.eyebrow} property={view.property} />
      <p className="px-1 text-sm leading-relaxed text-muted-foreground">{PUBLIC_COPY.report.intro}</p>
      <EmergencyNotice phone={view.emergencyPhone} />
      <ReportForm units={view.units} property={view.property} controllerName={view.controllerName} check={check} siteKey={siteKey} />
    </div>
  );
}
