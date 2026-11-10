'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useUser } from '@/firebase';

/**
 * The getting-started help: a checklist on the dashboard that ticks itself off
 * from what the landlord has actually done, and a short optional tour of the
 * menu. Nothing opens by itself except the checklist, which can be hidden; both
 * come back from Settings, Preferences, "Replay the tutorial".
 */
type TutorialContextType = {
  /** The tour step on screen, or null. */
  tourStep: number | null;
  startTour: () => void;
  nextStep: () => void;
  previousStep: () => void;
  endTour: () => void;
  checklistHidden: boolean;
  hideChecklist: () => void;
  /** Shows the checklist again and starts the tour: the Settings "replay" button. */
  replay: () => void;
};

const TutorialContext = createContext<TutorialContextType | undefined>(undefined);

const key = (uid: string, name: string) => `assetta_${name}:${uid}`;

function read(name: string): boolean {
  try {
    return localStorage.getItem(name) === '1';
  } catch {
    return false;
  }
}

function write(name: string, on: boolean) {
  try {
    if (on) localStorage.setItem(name, '1');
    else localStorage.removeItem(name);
  } catch {
    // Without storage the checklist simply shows again next time.
  }
}

export function TutorialProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [checklistHidden, setChecklistHidden] = useState(true);

  useEffect(() => {
    setChecklistHidden(user ? read(key(user.uid, 'checklist_hidden')) : true);
  }, [user]);

  const startTour = useCallback(() => setTourStep(0), []);
  const nextStep = useCallback(() => setTourStep((step) => (step === null ? null : step + 1)), []);
  const previousStep = useCallback(() => setTourStep((step) => (step === null || step === 0 ? step : step - 1)), []);
  const endTour = useCallback(() => {
    setTourStep(null);
    if (user) write(key(user.uid, 'tour_done'), true);
  }, [user]);

  const hideChecklist = useCallback(() => {
    setChecklistHidden(true);
    if (user) write(key(user.uid, 'checklist_hidden'), true);
  }, [user]);

  const replay = useCallback(() => {
    setChecklistHidden(false);
    if (user) write(key(user.uid, 'checklist_hidden'), false);
    setTourStep(0);
  }, [user]);

  const value = useMemo(
    () => ({ tourStep, startTour, nextStep, previousStep, endTour, checklistHidden, hideChecklist, replay }),
    [tourStep, startTour, nextStep, previousStep, endTour, checklistHidden, hideChecklist, replay]
  );

  return <TutorialContext.Provider value={value}>{children}</TutorialContext.Provider>;
}

export function useTutorial() {
  const context = useContext(TutorialContext);
  if (context === undefined) {
    throw new Error('useTutorial must be used within a TutorialProvider');
  }
  return context;
}
