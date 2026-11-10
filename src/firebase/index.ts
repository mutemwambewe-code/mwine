'use client';

import { firebaseConfig } from '@/firebase/config';
import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, type Firestore } from 'firebase/firestore'

// IMPORTANT: DO NOT MODIFY THIS FUNCTION
export function initializeFirebase() {
  if (!getApps().length) {
    // Important! initializeApp() is called without any arguments because Firebase App Hosting
    // integrates with the initializeApp() function to provide the environment variables needed to
    // populate the FirebaseOptions in production. It is critical that we attempt to call initializeApp()
    // without arguments.
    let firebaseApp;
    try {
      // Attempt to initialize via Firebase App Hosting environment variables
      firebaseApp = initializeApp();
    } catch {
      firebaseApp = initializeApp(firebaseConfig);
    }

    return getSdks(firebaseApp);
  }

  // If already initialized, return the SDKs with the already initialized App
  return getSdks(getApp());
}

let firestoreInstance: Firestore | null = null;

/**
 * Firestore with an on-device cache in the browser, so records already seen
 * open without a signal and changes made offline sync when it returns. One
 * cache is shared across tabs. Signing out clears it (signOutAndClear). On the
 * server, or where the browser has no IndexedDB, the normal memory cache is used.
 */
function firestoreFor(firebaseApp: FirebaseApp): Firestore {
  if (firestoreInstance) return firestoreInstance;
  const canPersist = typeof window !== 'undefined' && 'indexedDB' in window;
  try {
    firestoreInstance = canPersist
      ? initializeFirestore(firebaseApp, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
      : getFirestore(firebaseApp);
  } catch {
    // Already set up (a hot reload in development): use the existing instance.
    firestoreInstance = getFirestore(firebaseApp);
  }
  return firestoreInstance;
}

export function getSdks(firebaseApp: FirebaseApp) {
  return {
    firebaseApp,
    auth: getAuth(firebaseApp),
    firestore: firestoreFor(firebaseApp)
  };
}

export * from './provider';
export * from './client-provider';
export * from './firestore/use-collection';
export * from './firestore/use-doc';
export * from './non-blocking-updates';
export * from './non-blocking-login';
export * from './errors';
export * from './error-emitter';
