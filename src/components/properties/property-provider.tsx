'use client';

import { createContext, useContext, type ReactNode, useCallback, useMemo } from 'react';
import type { Property, PropertyUnit } from '@/lib/types';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, doc, setDoc, writeBatch, query, where, getDocs, type DocumentReference, type Firestore } from 'firebase/firestore';
import { useUser } from '@/firebase';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { turnOffPropertyCodes } from '@/app/actions/qr-codes';

/** A tenant whose unit changes when units are saved. */
export type TenantUnitUpdate = { tenantId: string; unitId: string; label: string };

type PropertyContextType = {
  properties: Property[];
  addProperty: (property: Omit<Property, 'id' | 'occupied'>) => Property | undefined;
  updateProperty: (property: Property) => Promise<void>;
  /** Saves a property's named units and moves the given tenants onto them, together. */
  saveUnits: (propertyId: string, units: PropertyUnit[], tenantUpdates?: TenantUnitUpdate[]) => Promise<void>;
  deleteProperty: (propertyId: string) => void;
  isInitialized: boolean;
};

const PropertyContext = createContext<PropertyContextType | undefined>(undefined);

/** Firestore takes at most 500 writes per batch; leave room for the property itself. */
const WRITES_PER_BATCH = 450;

async function commitInChunks(firestore: Firestore, writes: { ref: DocumentReference; data: Record<string, unknown> }[]) {
  for (let i = 0; i < writes.length; i += WRITES_PER_BATCH) {
    const batch = writeBatch(firestore);
    for (const { ref, data } of writes.slice(i, i + WRITES_PER_BATCH)) batch.set(ref, data, { merge: true });
    await batch.commit();
  }
}

export function PropertyProvider({ children }: { children: ReactNode }) {
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();

  const propertiesCollection = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'properties');
  }, [firestore, user]);

  const { data: properties, isLoading: isPropertiesLoading } = useCollection<Property>(propertiesCollection);

  const addProperty = useCallback((propertyData: Omit<Property, 'id' | 'occupied'>): Property | undefined => {
    if (!propertiesCollection) {
        console.error("Properties collection not available. Cannot add property.");
        return;
    };
    const newDocRef = doc(propertiesCollection);
    const newProperty: Property = {
        ...propertyData,
        // Billing counts `units`, so it always matches the named units.
        units: propertyData.unitList ? propertyData.unitList.length : propertyData.units,
        id: newDocRef.id,
        occupied: 0,
    };
    setDoc(newDocRef, newProperty);
    return newProperty;
  }, [propertiesCollection]);

  const updateProperty = useCallback(async (property: Property) => {
    if (!propertiesCollection || !firestore || !user) return;
    const previous = (properties || []).find((p) => p.id === property.id);
    await setDoc(doc(propertiesCollection, property.id), property, { merge: true });

    // Tenants record the property's name, so a rename carries over to them.
    if (previous && previous.name !== property.name) {
      const tenantsRef = collection(firestore, 'users', user.uid, 'tenants');
      const [byId, byName] = await Promise.all([
        getDocs(query(tenantsRef, where('propertyId', '==', property.id))),
        getDocs(query(tenantsRef, where('property', '==', previous.name))),
      ]);
      const refs = new Map([...byId.docs, ...byName.docs].map((d) => [d.id, d.ref]));
      await commitInChunks(
        firestore,
        [...refs.values()].map((ref) => ({ ref, data: { property: property.name, propertyId: property.id } }))
      );
    }
  }, [propertiesCollection, firestore, user, properties]);

  const saveUnits = useCallback(async (propertyId: string, units: PropertyUnit[], tenantUpdates: TenantUnitUpdate[] = []) => {
    if (!propertiesCollection || !firestore || !user) throw new Error('Please sign in again.');
    const property = (properties || []).find((p) => p.id === propertyId);

    // The property first, so tenants never point at a unit that is not saved yet.
    await setDoc(doc(propertiesCollection, propertyId), { unitList: units, units: units.length }, { merge: true });

    const tenantsRef = collection(firestore, 'users', user.uid, 'tenants');
    await commitInChunks(
      firestore,
      tenantUpdates.map((update) => ({
        ref: doc(tenantsRef, update.tenantId),
        data: { unitId: update.unitId, unit: update.label, propertyId, ...(property ? { property: property.name } : {}) },
      }))
    );
  }, [propertiesCollection, firestore, user, properties]);

  const deleteProperty = useCallback(async (propertyId: string) => {
    if (!firestore || !user || !propertiesCollection) return;
    const property = (properties || []).find((p) => p.id === propertyId);

    try {
        const tenantsCollectionRef = collection(firestore, 'users', user.uid, 'tenants');
        // Older tenants have no propertyId, only the property's name.
        const [byId, byName] = await Promise.all([
          getDocs(query(tenantsCollectionRef, where("propertyId", "==", propertyId))),
          property ? getDocs(query(tenantsCollectionRef, where("property", "==", property.name))) : Promise.resolve(null),
        ]);
        const tenantRefs = new Map([...byId.docs, ...(byName?.docs ?? [])].map((d) => [d.id, d.ref]));

        const refs = [...tenantRefs.values()];
        for (let i = 0; i < refs.length; i += WRITES_PER_BATCH) {
          const batch = writeBatch(firestore);
          refs.slice(i, i + WRITES_PER_BATCH).forEach((ref) => batch.delete(ref));
          await batch.commit();
        }

        // The property last, so a failure part-way never leaves tenants without it.
        const finalBatch = writeBatch(firestore);
        finalBatch.delete(doc(propertiesCollection, propertyId));
        await finalBatch.commit();

        // Its printed QR codes already show the neutral page once the property is
        // gone; this marks them turned off and clears their slots. Best effort.
        user
          .getIdToken()
          .then((idToken) => turnOffPropertyCodes(idToken, propertyId))
          .catch(() => {});
    } catch (error: any) {
        console.error("Error deleting property and associated tenants:", error);
         const permissionError = new FirestorePermissionError({
            path: `users/${user.uid}/properties/${propertyId}`,
            operation: 'delete',
        });
        errorEmitter.emit('permission-error', permissionError);
    }
  }, [firestore, user, propertiesCollection, properties]);


  const isInitialized = !isUserLoading && !isPropertiesLoading;
  const propertyList = useMemo(() => properties ?? [], [properties]);

  const value = useMemo(
    () => ({
      properties: propertyList,
      addProperty,
      updateProperty,
      saveUnits,
      deleteProperty,
      isInitialized,
    }),
    [propertyList, addProperty, updateProperty, saveUnits, deleteProperty, isInitialized]
  );

  return <PropertyContext.Provider value={value}>{children}</PropertyContext.Provider>;
}

export function useProperties() {
  const context = useContext(PropertyContext);
  if (context === undefined) {
    throw new Error('useProperties must be used within a PropertyProvider');
  }
  return context;
}
