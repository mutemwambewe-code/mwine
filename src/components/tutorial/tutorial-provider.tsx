'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useUser } from '@/firebase';
import type { PropertyType } from '@/lib/types';
import {
  ALL_PROPERTY_TYPE_VALUES,
} from '@/lib/property-vocabulary';
import {
  markWalkthroughCompleted,
  nextUnfinishedWalkthrough,
  readCompletedWalkthroughs,
  type WalkthroughId,
} from '@/lib/walkthroughs';

/**
 * Manages the getting-started onboarding checklist, preferred property type,
 * and Mwine's data-driven interactive walkthroughs.
 *
 * Completed walkthroughs are remembered per account in localStorage so they
 * never repeat unprompted, and every walkthrough can be skipped, paused, or
 * restarted anytime from the Help menu or Settings.
 */
type TutorialContextType = {
  /** Which walkthrough is currently active, or null. */
  activeWalkthrough: WalkthroughId | null;
  /** The step index within `activeWalkthrough`, or null. */
  tourStep: number | null;
  /** Walkthrough IDs this user has already finished. */
  completedWalkthroughs: WalkthroughId[];
  /** Property type chosen during onboarding (shapes walkthrough wording before a property exists). */
  preferredPropertyType: PropertyType | null;
  setPreferredPropertyType: (type: PropertyType) => void;
  startWalkthrough: (id: WalkthroughId) => void;
  startTour: () => void;
  nextStep: () => void;
  previousStep: () => void;
  completeActiveWalkthrough: () => void;
  endTour: () => void;
  checklistHidden: boolean;
  showChecklist: () => void;
  hideChecklist: () => void;
  /** Shows the checklist again and starts the first walkthrough: Settings "Replay the tutorial". */
  replay: () => void;
};

const TutorialContext = createContext<TutorialContextType | undefined>(undefined);

const key = (uid: string, name: string) => `assetta_${name}:${uid}`;

function readBool(name: string): boolean {
  try {
    return localStorage.getItem(name) === '1';
  } catch {
    return false;
  }
}

function writeBool(name: string, on: boolean) {
  try {
    if (on) localStorage.setItem(name, '1');
    else localStorage.removeItem(name);
  } catch {
    // Storage unavailable (private window); state remains in memory for this session.
  }
}

function readJson(name: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(name) ?? 'null');
  } catch {
    return null;
  }
}

function writeJson(name: string, value: unknown) {
  try {
    localStorage.setItem(name, JSON.stringify(value));
  } catch {
    // Ignore storage errors in private browsing.
  }
}

function readPropertyType(name: string): PropertyType | null {
  try {
    const raw = localStorage.getItem(name);
    if (raw && (ALL_PROPERTY_TYPE_VALUES as readonly string[]).includes(raw)) {
      return raw as PropertyType;
    }
    return null;
  } catch {
    return null;
  }
}

export function TutorialProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const [activeWalkthrough, setActiveWalkthrough] = useState<WalkthroughId | null>(null);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [completedWalkthroughs, setCompletedWalkthroughs] = useState<WalkthroughId[]>([]);
  const [preferredPropertyType, setPreferredPropertyTypeState] = useState<PropertyType | null>(null);
  const [checklistHidden, setChecklistHidden] = useState(true);

  useEffect(() => {
    if (!user) {
      setChecklistHidden(true);
      setCompletedWalkthroughs([]);
      setPreferredPropertyTypeState(null);
      setActiveWalkthrough(null);
      setTourStep(null);
      return;
    }
    setChecklistHidden(readBool(key(user.uid, 'checklist_hidden')));
    setCompletedWalkthroughs(readCompletedWalkthroughs(readJson(key(user.uid, 'walkthroughs_done'))));
    setPreferredPropertyTypeState(readPropertyType(key(user.uid, 'preferred_property_type')));
  }, [user]);

  const setPreferredPropertyType = useCallback(
    (type: PropertyType) => {
      setPreferredPropertyTypeState(type);
      if (user) {
        try {
          localStorage.setItem(key(user.uid, 'preferred_property_type'), type);
        } catch {
          // Ignore storage errors.
        }
      }
    },
    [user]
  );

  const startWalkthrough = useCallback((id: WalkthroughId) => {
    setActiveWalkthrough(id);
    setTourStep(0);
  }, []);

  const startTour = useCallback(() => {
    const next = nextUnfinishedWalkthrough(completedWalkthroughs) ?? 'add-property';
    setActiveWalkthrough(next);
    setTourStep(0);
  }, [completedWalkthroughs]);

  const nextStep = useCallback(() => {
    setTourStep((step) => (step === null ? null : step + 1));
  }, []);

  const previousStep = useCallback(() => {
    setTourStep((step) => (step === null || step === 0 ? step : step - 1));
  }, []);

  const completeActiveWalkthrough = useCallback(() => {
    if (activeWalkthrough) {
      setCompletedWalkthroughs((prev) => {
        const updated = markWalkthroughCompleted(prev, activeWalkthrough);
        if (user) writeJson(key(user.uid, 'walkthroughs_done'), updated);
        return updated;
      });
    }
    setActiveWalkthrough(null);
    setTourStep(null);
    if (user) writeBool(key(user.uid, 'tour_done'), true);
  }, [activeWalkthrough, user]);

  const endTour = useCallback(() => {
    setActiveWalkthrough(null);
    setTourStep(null);
    if (user) writeBool(key(user.uid, 'tour_done'), true);
  }, [user]);

  const showChecklist = useCallback(() => {
    setChecklistHidden(false);
    if (user) writeBool(key(user.uid, 'checklist_hidden'), false);
  }, [user]);

  const hideChecklist = useCallback(() => {
    setChecklistHidden(true);
    if (user) writeBool(key(user.uid, 'checklist_hidden'), true);
  }, [user]);

  const replay = useCallback(() => {
    setChecklistHidden(false);
    setCompletedWalkthroughs([]);
    if (user) {
      writeBool(key(user.uid, 'checklist_hidden'), false);
      writeJson(key(user.uid, 'walkthroughs_done'), []);
    }
    setActiveWalkthrough('add-property');
    setTourStep(0);
  }, [user]);

  const value = useMemo(
    () => ({
      activeWalkthrough,
      tourStep,
      completedWalkthroughs,
      preferredPropertyType,
      setPreferredPropertyType,
      startWalkthrough,
      startTour,
      nextStep,
      previousStep,
      completeActiveWalkthrough,
      endTour,
      checklistHidden,
      showChecklist,
      hideChecklist,
      replay,
    }),
    [
      activeWalkthrough,
      tourStep,
      completedWalkthroughs,
      preferredPropertyType,
      setPreferredPropertyType,
      startWalkthrough,
      startTour,
      nextStep,
      previousStep,
      completeActiveWalkthrough,
      endTour,
      checklistHidden,
      showChecklist,
      hideChecklist,
      replay,
    ]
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
