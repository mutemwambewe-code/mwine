import type { PublicApplyView } from '@/lib/qr/public-view';
import { ApplyForm } from './apply-form';
import { PUBLIC_COPY } from './copy';
import { PropertyHeading } from './notices';

type Props = { view: PublicApplyView; check: 'on' | 'off' | 'unavailable'; siteKey: string | null };

/** For people who want to rent at the property. Shows nothing about tenants or occupancy beyond "full". */
export function ApplyPage({ view, check, siteKey }: Props) {
  const copy = PUBLIC_COPY.apply;
  return (
    <div className="space-y-4">
      <PropertyHeading eyebrow={view.waitingList ? copy.waitingListEyebrow : copy.eyebrow} property={view.property} />
      <p className="px-1 text-sm leading-relaxed text-muted-foreground">
        {view.waitingList ? copy.waitingListIntro : copy.intro}
      </p>
      <ApplyForm waitingList={view.waitingList} property={view.property} controllerName={view.controllerName} check={check} siteKey={siteKey} />
    </div>
  );
}
