import type { PublicApplyView } from '@/lib/qr/public-view';
import { PUBLIC_COPY } from './copy';
import { FormPlaceholder, PropertyHeading } from './notices';

/** For people who want to rent at the property. Shows nothing about tenants or occupancy beyond "full". */
export function ApplyPage({ view }: { view: PublicApplyView }) {
  const copy = PUBLIC_COPY.apply;
  return (
    <div className="space-y-4">
      <PropertyHeading eyebrow={view.waitingList ? copy.waitingListEyebrow : copy.eyebrow} property={view.property} />
      <p className="px-1 text-sm leading-relaxed text-muted-foreground">
        {view.waitingList ? copy.waitingListIntro : copy.intro}
      </p>
      <FormPlaceholder />
    </div>
  );
}
