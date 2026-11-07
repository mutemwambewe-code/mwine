import { InactiveNotice } from '@/components/public/notices';

/** Missing, malformed, revoked and paused codes all land here, with no hint which. */
export default function InactiveCode() {
  return <InactiveNotice kind="code" />;
}
