'use client';

import { signOut, type Auth } from 'firebase/auth';
import { clearIndexedDbPersistence, terminate, type Firestore } from 'firebase/firestore';

/**
 * Signs out and removes the records this device kept for offline use, so the
 * next person on a shared phone or computer never sees them. The page then
 * reloads at /login, because a cleared Firestore cannot be used again.
 */
export async function signOutAndClear(auth: Auth, firestore: Firestore): Promise<void> {
  await signOut(auth);
  try {
    await terminate(firestore);
    await clearIndexedDbPersistence(firestore);
  } catch {
    // Another tab may still hold the cache; it is cleared when that tab signs out or closes.
  }
  try {
    sessionStorage.clear();
  } catch {
    // Nothing kept.
  }
  window.location.replace('/login');
}
