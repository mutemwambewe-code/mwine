'use client';

import { Suspense } from 'react';
import { RequestsInbox } from '@/components/requests/requests-inbox';

export default function RequestsPage() {
  return (
    <Suspense>
      <RequestsInbox />
    </Suspense>
  );
}
