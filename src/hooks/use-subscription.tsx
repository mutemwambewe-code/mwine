'use client';

import { createContext, useContext, useMemo, ReactNode, useEffect, useState } from 'react';
import { useUser, useFirestore, useDoc } from '@/firebase';
import { UserProfile } from '@/lib/types';
import { isPaidAccessCurrent, isTrialCurrent } from '@/lib/subscription-access';
import { doc } from 'firebase/firestore';

interface SubscriptionState {
  status: UserProfile['subscription_status'];
  plan: UserProfile['plan'];
  trial_end_date: string | null;
  current_period_end: string | null;
  isTrial: boolean;
  isActive: boolean;
  isGated: boolean;
  isAdmin: boolean;
  /** A new account that has not used its one free trial. */
  isTrialAvailable: boolean;
}

interface SubscriptionContextType {
  userProfile: UserProfile | null;
  subscription: SubscriptionState;
  isLoading: boolean;
}

const SubscriptionContext = createContext<SubscriptionContextType | undefined>(undefined);

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const { user, isUserLoading: isAuthLoading } = useUser();
  const firestore = useFirestore();

  const userDocRef = useMemo(() => {
    if (!user || !firestore) return null;
    return doc(firestore, 'users', user.uid);
  }, [user, firestore]);

  const { data: realUserProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userDocRef);

  const userProfile = useMemo<UserProfile | null>(
    () =>
      realUserProfile ||
      (user
        ? ({
            uid: user.uid,
            email: user.email || '',
            name: user.displayName || 'User',
            subscription_status: 'INACTIVE',
            role: 'USER',
          } as UserProfile)
        : null),
    [realUserProfile, user]
  );

  const subscription = useMemo<SubscriptionState>(() => {
    if (!userProfile) {
      return {
        status: null,
        plan: null,
        isTrial: false,
        isActive: false,
        isGated: false,
        isAdmin: false,
        isTrialAvailable: false,
        trial_end_date: null,
        current_period_end: null,
      };
    }

    const status = userProfile.subscription_status;
    const isAdmin = userProfile.role === 'ADMIN';
    const isTrial = isTrialCurrent(userProfile);
    const isActive = isAdmin || isPaidAccessCurrent(userProfile);

    // Determine if user should be gated
    // Gated if not active AND not trialing
    const isGated = !isActive && !isTrial;

    return {
      status,
      plan: userProfile.plan,
      isTrial,
      isActive,
      isGated,
      isAdmin,
      // Signup writes equal dates. The server moves the end date when a trial starts.
      isTrialAvailable:
        status === 'INACTIVE' && !userProfile.current_period_end && userProfile.trial_start_date === userProfile.trial_end_date,
      trial_end_date: userProfile.trial_end_date,
      current_period_end: userProfile.current_period_end,
    };
  }, [userProfile]);

  const isLoading = isAuthLoading || isProfileLoading;

  const value = useMemo(
    () => ({
      userProfile,
      subscription,
      isLoading,
    }),
    [userProfile, subscription, isLoading]
  );

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
}

export function useSubscription() {
  const context = useContext(SubscriptionContext);
  if (context === undefined) {
    throw new Error('useSubscription must be used within a SubscriptionProvider');
  }
  return context;
}
