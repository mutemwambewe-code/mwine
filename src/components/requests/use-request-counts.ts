'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { getRequestCounts } from '@/app/actions/requests';
import { useUser } from '@/firebase';
import type { RequestCounts } from '@/lib/requests/shared';

/**
 * New applications and unhandled reports, for the badge on the Requests link.
 * One shared store, so the sidebar and the mobile menu make one request between
 * them, refreshed every few minutes and whenever the inbox changes something.
 */
const REFRESH_MS = 5 * 60 * 1000;

let counts: RequestCounts | null = null;
let fetchedAt = 0;
/** Whose counts these are, so a different sign-in on the same tab never sees them. */
let countsUid: string | null = null;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const FAILURE_BACKOFF_MS = 60 * 1000;

async function fetchCounts(uid: string, getToken: () => Promise<string>) {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const result = await getRequestCounts(await getToken());
      if (uid === countsUid) {
        if (result.ok) {
          counts = result.value;
          fetchedAt = Date.now();
          emit();
        } else {
          // Back off for 60s instead of leaving fetchedAt = 0 and retrying on every route change.
          fetchedAt = Date.now() - (REFRESH_MS - FAILURE_BACKOFF_MS);
        }
      }
    } catch {
      if (uid === countsUid) {
        fetchedAt = Date.now() - (REFRESH_MS - FAILURE_BACKOFF_MS);
      }
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Sets the counts straight from the inbox after a change, without another request. */
export function setRequestCounts(next: RequestCounts) {
  counts = next;
  fetchedAt = Date.now();
  emit();
}

export function useRequestCounts(): RequestCounts | null {
  const { user } = useUser();
  const value = useSyncExternalStore(subscribe, () => counts, () => null);

  useEffect(() => {
    if (!user) return;
    if (countsUid !== user.uid) {
      countsUid = user.uid;
      counts = null;
      fetchedAt = 0;
      emit();
    }
    const getToken = () => user.getIdToken();
    if (Date.now() - fetchedAt > REFRESH_MS) void fetchCounts(user.uid, getToken);
    const timer = window.setInterval(() => void fetchCounts(user.uid, getToken), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [user]);

  return value;
}
