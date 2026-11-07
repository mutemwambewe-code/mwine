'use client';

import { useCallback, useMemo } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { useDoc, useFirestore, useUser } from '@/firebase';
import {
  sanitizeRentPaymentDetails,
  type RentPaymentDetails,
} from '@/lib/rent-payment-details';

/**
 * The landlord's own rent payment details, kept on their profile and shown on
 * every invoice. The server reads and cleans them again before sending anything.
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
      if (!profileRef) throw new Error('Please sign in again.');
      // A merge only touches this field, which the security rules allow the owner to change.
      await setDoc(
        profileRef,
        { rent_payment_details: { ...sanitizeRentPaymentDetails(next), updatedAt: new Date().toISOString() } },
        { merge: true }
      );
    },
    [profileRef]
  );

  return { details, landlordName, isLoading, save };
}
