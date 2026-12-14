'use client';

import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useProperties } from '@/components/properties/property-provider';
import { propertyVocabulary } from '@/lib/property-vocabulary';
import { getWalkthrough, type WalkthroughStep } from '@/lib/walkthroughs';
import { useTutorial } from './tutorial-provider';

type TargetMeasurement = {
  element: HTMLElement | null;
  rect: { top: number; left: number; width: number; height: number } | null;
  checked: boolean;
};

function findTarget(step: WalkthroughStep | null): HTMLElement | null {
  if (!step) return null;
  const primary = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
  if (primary) {
    const box = primary.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) return primary;
  }
  if (step.fallbackTarget) {
    const fallback = document.querySelector<HTMLElement>(`[data-tour="${step.fallbackTarget}"]`);
    if (fallback) {
      const box = fallback.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) return fallback;
    }
  }
  return null;
}

function useTargetMeasurement(step: WalkthroughStep | null): TargetMeasurement {
  const [measurement, setMeasurement] = useState<TargetMeasurement>({ element: null, rect: null, checked: false });

  useLayoutEffect(() => {
    if (!step) {
      setMeasurement({ element: null, rect: null, checked: false });
      return;
    }

    const measure = () => {
      const element = findTarget(step);
      const box = element?.getBoundingClientRect();
      const rect =
        box && box.width > 0 && box.height > 0
          ? { top: box.top, left: box.left, width: box.width, height: box.height }
          : null;
      setMeasurement({ element, rect, checked: true });
    };

    measure();
    const retry = window.setTimeout(measure, 120);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(retry);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step]);

  return measurement;
}

/**
 * Interactive guided walkthrough: highlights the real target button with a soft
 * Signal Orange outline, dims the rest of the screen without blocking clicks on
 * the target, advances automatically if the user clicks the highlighted button,
 * and quietly ends if a target cannot be found on desktop.
 */
export function Tour() {
  const {
    activeWalkthrough,
    tourStep,
    preferredPropertyType,
    nextStep,
    previousStep,
    completeActiveWalkthrough,
    endTour,
  } = useTutorial();
  const { properties } = useProperties();

  const vocab = useMemo(
    () => propertyVocabulary(preferredPropertyType ?? properties[0] ?? 'Apartment Complex'),
    [preferredPropertyType, properties]
  );

  const walkthrough = useMemo(
    () => (activeWalkthrough ? getWalkthrough(activeWalkthrough, vocab) : null),
    [activeWalkthrough, vocab]
  );

  const step =
    walkthrough && tourStep !== null && tourStep < walkthrough.steps.length
      ? walkthrough.steps[tourStep]
      : null;

  const { element, rect, checked } = useTargetMeasurement(step);

  // If the user advances past the last step, mark the walkthrough complete cleanly.
  useEffect(() => {
    if (walkthrough && tourStep !== null && tourStep >= walkthrough.steps.length) {
      completeActiveWalkthrough();
    }
  }, [walkthrough, tourStep, completeActiveWalkthrough]);

  // Auto-advance when the user clicks the highlighted target themselves.
  useEffect(() => {
    if (!element || !step) return;
    const onClick = () => {
      if (walkthrough && tourStep !== null && tourStep >= walkthrough.steps.length - 1) {
        completeActiveWalkthrough();
      } else {
        nextStep();
      }
    };
    element.addEventListener('click', onClick, { once: true });
    return () => element.removeEventListener('click', onClick);
  }, [element, step, walkthrough, tourStep, nextStep, completeActiveWalkthrough]);

  // Quietly end if a target cannot be found on desktop rather than showing a broken bubble.
  useEffect(() => {
    if (!step || !checked || rect) return;
    if (typeof window !== 'undefined' && window.innerWidth >= 640) {
      const timer = window.setTimeout(() => {
        if (!findTarget(step)) endTour();
      }, 220);
      return () => window.clearTimeout(timer);
    }
  }, [step, checked, rect, endTour]);

  // Keyboard shortcuts: Esc to skip, arrows to step.
  useEffect(() => {
    if (!step) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') endTour();
      if (event.key === 'ArrowRight') nextStep();
      if (event.key === 'ArrowLeft') previousStep();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, endTour, nextStep, previousStep]);

  if (!walkthrough || !step || tourStep === null) return null;

  const isLast = tourStep === walkthrough.steps.length - 1;
  const pad = 6;

  // Position bubble cleanly beside the highlighted target while staying inside the viewport.
  let bubbleStyle: { top: number; left: number } | undefined;
  if (rect && typeof window !== 'undefined' && window.innerWidth >= 640) {
    const bubbleWidth = 320;
    const spaceRight = window.innerWidth - (rect.left + rect.width + 20);
    const left =
      spaceRight >= bubbleWidth
        ? rect.left + rect.width + 18
        : Math.max(16, Math.min(rect.left, window.innerWidth - bubbleWidth - 16));
    const top =
      spaceRight >= bubbleWidth
        ? Math.max(16, Math.min(rect.top - 8, window.innerHeight - 250))
        : Math.max(16, Math.min(rect.top + rect.height + 16, window.innerHeight - 250));
    bubbleStyle = { top, left };
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-[70]" role="dialog" aria-modal="false" aria-label={walkthrough.title}>
      {/* Spotlight: dims everything except the highlighted element, while keeping the target clickable. */}
      {rect ? (
        <div
          className="pointer-events-none fixed rounded-xl ring-2 ring-[#F97420] transition-all duration-300"
          style={{
            top: rect.top - pad,
            left: rect.left - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
            boxShadow: '0 0 0 9999px rgba(0, 20, 74, 0.38)',
          }}
        />
      ) : (
        <div className="pointer-events-auto fixed inset-0 bg-[#00144A]/35" onClick={endTour} aria-hidden />
      )}

      <div
        className={
          bubbleStyle
            ? 'pointer-events-auto fixed w-80 animate-in fade-in duration-200'
            : 'pointer-events-auto fixed inset-x-4 bottom-4 mx-auto max-w-sm animate-in fade-in slide-in-from-bottom-4 duration-200 sm:bottom-8'
        }
        style={bubbleStyle}
      >
        <div className="rounded-xl border border-border bg-card p-4 shadow-[0_10px_30px_-12px_rgba(0,20,74,0.3)]">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Compass className="h-3.5 w-3.5 text-[#F97420]" aria-hidden />
              Step {tourStep + 1} of {walkthrough.steps.length}
            </span>
            <button
              type="button"
              onClick={endTour}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              Skip
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>

          <h2 className="mt-2 text-base font-bold text-foreground">{step.title}</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.message}</p>

          <div className="mt-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {tourStep > 0 && (
                <Button variant="ghost" size="sm" onClick={previousStep} className="h-8 px-2" aria-label="Previous step">
                  <ArrowLeft className="h-3.5 w-3.5" />
                </Button>
              )}
              {step.href && step.actionLabel && (
                <Button variant="outline" size="sm" asChild className="h-8 text-xs">
                  <Link href={step.href} onClick={isLast ? completeActiveWalkthrough : nextStep}>
                    {step.actionLabel}
                  </Link>
                </Button>
              )}
            </div>
            <Button size="sm" className="h-8" onClick={isLast ? completeActiveWalkthrough : nextStep}>
              {isLast ? 'Done' : 'Next'}
              {!isLast && <ArrowRight className="ml-1 h-3.5 w-3.5" />}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
