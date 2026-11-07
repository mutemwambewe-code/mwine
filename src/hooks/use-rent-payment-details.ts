'use client';

import { useCallback, useMemo } from 'react';
import { doc } from 'firebase/firestore';
import { useDoc, useFirestore, useUser } from '@/firebase';
import { saveRentPaymentDetails } from '@/app/actions/rent-payment-details';
import {
  sanitizeRentPaymentDetails,
  type RentPaymentDetails,
} from '@/lib/rent-payment-details';

/**
 * The landlord's own rent payment details, kept on their profile and shown on
 * every invoice. Changes are saved by the server, which also emails the account
 * owner, so a change made by someone else in the account never goes unnoticed.
 */
export function useRentPaymentDetails() {
  const firestore = useFirestore();
  const { user } = useUser();

  const profileRef = useMemo(
    () => (user ? doc(firestore, 'users', user.uid) : null),
    [firestore, user]
  );
  const { data, isLoading } = useDoc<{ rent_payment_details?: unknown; name?: string }>(profileRef);

  const details = useMemo(() => sanitizeRentPaymentDetails(data?.rent_payment_details), [data]);
  const landlordName = (data?.name || user?.displayName || '').trim() || 'Your landlord';

  const save = useCallback(
    async (next: RentPaymentDetails) => {
      if (!user) throw new Error('Please sign in again.');
      const result = await saveRentPaymentDetails(await user.getIdToken(), next);
      if (!result.ok) throw new Error(result.message);
      return result;
    },
    [user]
  );

  return { details, landlordName, isLoading, save };
}
