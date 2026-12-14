'use client';

import { createContext, useContext, type ReactNode, useMemo, useCallback, useState, useEffect } from 'react';
import type { UtilityBill } from '@/lib/types';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, doc, setDoc, deleteDoc } from 'firebase/firestore';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { effectiveUtilityStatus } from '@/lib/utilities';

type UtilityContextType = {
  utilityBills: UtilityBill[];
  addUtilityBill: (bill: Omit<UtilityBill, 'id' | 'status'>) => Promise<void>;
  updateUtilityBill: (bill: UtilityBill) => Promise<void>;
  markUtilityBillPaid: (bill: UtilityBill) => Promise<void>;
  deleteUtilityBill: (billId: string) => void;
  isInitialized: boolean;
  enable: () => void;
};

const UtilityContext = createContext<UtilityContextType | undefined>(undefined);

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

export function UtilityProvider({ children }: { children: ReactNode }) {
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();
  const [enabled, setEnabled] = useState(false);
  const enable = useCallback(() => setEnabled(true), []);

  const billsCollection = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'utilitybills');
  }, [firestore, user]);

  const subscribedBills = useMemoFirebase(() => {
    if (!enabled || !billsCollection) return null;
    return billsCollection;
  }, [enabled, billsCollection]);

  const { data: billsData, isLoading: isBillsLoading } = useCollection<UtilityBill>(subscribedBills);

  const utilityBills = useMemo(() => {
    const today = new Date();
    return (billsData || [])
      .map((bill) => ({
        ...bill,
        status: effectiveUtilityStatus(bill, today),
      }))
      .sort((a, b) => new Date(b.billingPeriodStart).getTime() - new Date(a.billingPeriodStart).getTime());
  }, [billsData]);

  const addUtilityBill = useCallback(
    async (billData: Omit<UtilityBill, 'id' | 'status'>) => {
      if (!billsCollection) return;
      const newDocRef = doc(billsCollection);
      const newBill: UtilityBill = stripUndefined({
        ...billData,
        id: newDocRef.id,
        status: effectiveUtilityStatus({ status: 'Pending', dueDate: billData.dueDate }),
      });
      await setDoc(newDocRef, newBill);
    },
    [billsCollection]
  );

  const updateUtilityBill = useCallback(
    async (bill: UtilityBill) => {
      if (!billsCollection) return;
      const docRef = doc(billsCollection, bill.id);
      await setDoc(docRef, stripUndefined(bill), { merge: true });
    },
    [billsCollection]
  );

  const markUtilityBillPaid = useCallback(
    async (bill: UtilityBill) => {
      if (!billsCollection) return;
      const docRef = doc(billsCollection, bill.id);
      await setDoc(
        docRef,
        {
          status: 'Paid',
          paidDate: new Date().toISOString(),
        },
        { merge: true }
      );
    },
    [billsCollection]
  );

  const deleteUtilityBill = useCallback(
    (billId: string) => {
      if (!billsCollection) return;
      const docRef = doc(billsCollection, billId);
      deleteDoc(docRef).catch(async () => {
        const permissionError = new FirestorePermissionError({
          path: docRef.path,
          operation: 'delete',
        });
        errorEmitter.emit('permission-error', permissionError);
      });
    },
    [billsCollection]
  );

  const isInitialized = enabled && !isUserLoading && !isBillsLoading;

  const value = useMemo(
    () => ({
      utilityBills,
      addUtilityBill,
      updateUtilityBill,
      markUtilityBillPaid,
      deleteUtilityBill,
      isInitialized,
      enable,
    }),
    [utilityBills, addUtilityBill, updateUtilityBill, markUtilityBillPaid, deleteUtilityBill, isInitialized, enable]
  );

  return <UtilityContext.Provider value={value}>{children}</UtilityContext.Provider>;
}

export function useUtility() {
  const context = useContext(UtilityContext);
  if (context === undefined) {
    throw new Error('useUtility must be used within a UtilityProvider');
  }
  const { enable } = context;
  useEffect(() => {
    enable();
  }, [enable]);
  return context;
}
