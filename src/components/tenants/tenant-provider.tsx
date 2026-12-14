'use client';

import { createContext, useContext, ReactNode, useEffect, useCallback, useMemo } from 'react';
import type { Tenant, Payment, Invoice } from '@/lib/types';
import { calculateRentDetails } from '@/lib/rent';
import { useAuth, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, doc, setDoc, deleteDoc } from 'firebase/firestore';
import { useUser } from '@/firebase';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { useProperties } from '../properties/property-provider';

type TenantContextType = {
  tenants: Tenant[];
  /** Resolves to the new tenant's ID once it is saved. */
  addTenant: (tenant: Omit<Tenant, 'id' | 'avatarUrl' | 'rentStatus' | 'paymentHistorySummary' | 'paymentHistory' | 'nextDueDate'>) => Promise<string | undefined>;
  updateTenant: (tenant: Tenant) => void;
  deleteTenant: (tenantId: string) => void;
  logPayment: (tenantId: string, payment: Omit<Payment, 'id'>) => Promise<Payment | undefined>;
  deletePayment: (tenantId: string, paymentId: string) => void;
  addInvoice: (invoice: Omit<Invoice, 'id'>) => Promise<Invoice | undefined>;
  getInvoicesForTenant: (tenantId: string) => Promise<Invoice[]>;
  isInitialized: boolean;
};

const TenantContext = createContext<TenantContextType | undefined>(undefined);

export function TenantProvider({ children }: { children: ReactNode }) {
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();
  const { properties } = useProperties();

  const tenantsCollection = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'tenants');
  }, [firestore, user]);

  const invoicesCollection = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'invoices');
  }, [firestore, user]);

  const { data: tenantsData, isLoading: isTenantsLoading } = useCollection<Tenant>(tenantsCollection);

  const tenants = useMemo(() => {
    // One lookup table instead of searching every property for every tenant.
    const propertiesByName = new Map(properties.map((p) => [p.name, p]));
    return (tenantsData || []).map(tenant => {
      const { rentStatus, nextDueDate, balance, leaseEnded } = calculateRentDetails(tenant);
      const property = propertiesByName.get(tenant.property);
      return {
        ...tenant,
        rentStatus,
        nextDueDate,
        paymentHistory: tenant.paymentHistory || [],
        // The stored ID wins; older tenants without one are matched by name.
        propertyId: tenant.propertyId || property?.id,
        balance,
        leaseEnded,
      }
    });
  }, [tenantsData, properties]);

  const addTenant = useCallback(async (tenantData: Omit<Tenant, 'id' | 'avatarUrl' | 'rentStatus' | 'paymentHistorySummary' | 'paymentHistory' | 'nextDueDate'>) => {
    if (!tenantsCollection) {
      console.error("Tenants collection not available. Cannot add tenant.");
      return undefined;
    }
    const newDocRef = doc(tenantsCollection);
    const property = properties.find(p => p.name === tenantData.property);

    const newTenant: Omit<Tenant, 'rentStatus' | 'nextDueDate'> & { paymentHistory: Payment[] } = {
      ...tenantData,
      email: tenantData.email || '',
      id: newDocRef.id,
      avatarUrl: '',
      paymentHistorySummary: 'New tenant.',
      paymentHistory: [],
      // The ID the form chose wins: two properties can share a name.
      propertyId: tenantData.propertyId || property?.id,
    };
    const { rentStatus, nextDueDate, balance } = calculateRentDetails(newTenant as Tenant);
    const tenantWithStatus: Tenant = {
      ...(newTenant as Tenant),
      rentStatus,
      nextDueDate,
      balance,
    }
    await setDoc(newDocRef, tenantWithStatus);
    return newDocRef.id;
  }, [tenantsCollection, properties]);

  const updateTenant = useCallback(async (tenant: Tenant) => {
    if (!tenantsCollection) return;
    const docRef = doc(tenantsCollection, tenant.id);
    const stored = { ...tenant };
    // Worked out again on every read, so it is never saved.
    delete stored.leaseEnded;
    const { rentStatus, nextDueDate, balance } = calculateRentDetails(stored);
    const tenantWithStatus = {
      ...stored,
      rentStatus,
      nextDueDate,
      balance
    }
    await setDoc(docRef, tenantWithStatus, { merge: true });
  }, [tenantsCollection]);

  const deleteTenant = useCallback((tenantId: string) => {
    if (!tenantsCollection) return;
    const docRef = doc(tenantsCollection, tenantId);
    deleteDoc(docRef).catch(async (serverError) => {
      const permissionError = new FirestorePermissionError({
        path: docRef.path,
        operation: 'delete',
      });
      errorEmitter.emit('permission-error', permissionError);
    });
  }, [tenantsCollection]);

  const logPayment = useCallback(async (tenantId: string, payment: Omit<Payment, 'id'>) => {
    const tenant = tenants.find(t => t.id === tenantId);
    if (!tenant || !tenantsCollection) return undefined;

    const newPayment: Payment = {
      ...payment,
      id: `p${Date.now()}`
    }

    const updatedTenant: Tenant = {
      ...tenant,
      paymentHistory: [newPayment, ...(tenant.paymentHistory || [])].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    }
    await updateTenant(updatedTenant);
    return newPayment;
  }, [tenants, tenantsCollection, updateTenant]);

  const deletePayment = useCallback(async (tenantId: string, paymentId: string) => {
    const tenant = tenants.find(t => t.id === tenantId);
    if (!tenant || !tenantsCollection) return;

    const updatedTenant: Tenant = {
      ...tenant,
      paymentHistory: (tenant.paymentHistory || []).filter(p => p.id !== paymentId),
    }
    await updateTenant(updatedTenant);
  }, [tenants, tenantsCollection, updateTenant]);

  const addInvoice = useCallback(async (invoiceData: Omit<Invoice, 'id'>) => {
    if (!invoicesCollection) {
      console.error("Invoices collection not available. Cannot add invoice.");
      return;
    }
    const newDocRef = doc(invoicesCollection);
    const newInvoice: Invoice = {
      ...invoiceData,
      id: newDocRef.id,
    };
    await setDoc(newDocRef, newInvoice);
    return newInvoice;
  }, [invoicesCollection]);

  const getInvoicesForTenant = useCallback(async (tenantId: string) => {
    if (!invoicesCollection) return [];
    const { getDocs, query, where } = await import('firebase/firestore');
    const q = query(invoicesCollection, where("tenantId", "==", tenantId));
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => doc.data() as Invoice);
  }, [invoicesCollection]);

  const isInitialized = !isUserLoading && !isTenantsLoading;

  const value = useMemo(
    () => ({
      tenants,
      addTenant,
      updateTenant,
      deleteTenant,
      logPayment,
      deletePayment,
      addInvoice,
      getInvoicesForTenant,
      isInitialized,
    }),
    [tenants, addTenant, updateTenant, deleteTenant, logPayment, deletePayment, addInvoice, getInvoicesForTenant, isInitialized]
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export function useTenants() {
  const context = useContext(TenantContext);
  if (context === undefined) {
    throw new Error('useTenants must be used within a TenantProvider');
  }
  return context;
}
