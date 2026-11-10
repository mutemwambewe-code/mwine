'use client';

import { useEffect, useLayoutEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Building, Inbox, MessageSquare, Sparkles, Users, X, Zap, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTutorial } from './tutorial-provider';

/**
 * A one-minute tour of the menu. On wide screens each step points at its menu
 * item with a soft spotlight; on phones, where the menu is folded away, the
 * same cards sit at the bottom of the screen. Esc or "Skip" ends it at any time.
 * No library: it measures the menu item and draws a ring around it.
 */
export const TOUR_STEPS: { target: string; href: string; icon: LucideIcon; title: string; body: string }[] = [
  {
    target: 'properties',
    href: '/properties',
    icon: Building,
    title: 'Start with your buildings',
    body: 'Add each property and name its units. Tenants, invoices, reports and QR codes all hang off them.',
  },
  {
    target: 'tenants',
    href: '/tenants',
    icon: Users,
    title: 'Add your tenants',
    body: 'Give each tenant their unit, rent and lease dates. Assetta works out who has paid and who is late, every day.',
  },
  {
    target: 'communication',
    href: '/communication',
    icon: MessageSquare,
    title: 'Reach tenants in seconds',
    body: 'Send a reminder or a notice by SMS or email, to one tenant or a whole building, from a ready-made template.',
  },
  {
    target: 'automations',
    href: '/automations',
    icon: Zap,
    title: 'Let Assetta do the chasing',
    body: 'Switch on rent reminders and receipts, and they go out for you each morning. You stay in control of every word.',
  },
  {
    target: 'requests',
    href: '/requests',
    icon: Inbox,
    title: 'Hear from residents and applicants',
    body: 'Repairs, complaints and rental applications from your QR codes arrive here, ready to act on.',
  },
];

type Rect = { top: number; left: number; width: number; height: number };

function useTargetRect(target: string | null): Rect | null {
  const [rect, setRect] = useState<Rect | null>(null);
  useLayoutEffect(() => {
    if (!target) {
      setRect(null);
      return;
    }
    const measure = () => {
      const element = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
      const box = element?.getBoundingClientRect();
      // Hidden menus (phones) have no size: the card then shows without a spotlight.
      setRect(box && box.width > 0 && box.height > 0 ? { top: box.top, left: box.left, width: box.width, height: box.height } : null);
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [target]);
  return rect;
}

export function Tour() {
  const { tourStep, nextStep, previousStep, endTour } = useTutorial();
  const step = tourStep !== null ? TOUR_STEPS[tourStep] : null;
  const finished = tourStep !== null && tourStep >= TOUR_STEPS.length;
  const rect = useTargetRect(step?.target ?? null);

  useEffect(() => {
    if (tourStep === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') endTour();
      if (event.key === 'ArrowRight') nextStep();
      if (event.key === 'ArrowLeft') previousStep();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tourStep, endTour, nextStep, previousStep]);

  if (tourStep === null) return null;

  const pad = 6;
  const card = rect
    ? { top: Math.max(16, Math.min(rect.top - 8, window.innerHeight - 260)), left: rect.left + rect.width + 20 }
    : null;

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="false" aria-label="Quick tour">
      {/* A soft spotlight: everything dims except the menu item being explained. */}
      {rect && !finished ? (
        <div
          className="pointer-events-none fixed rounded-2xl ring-2 ring-[#F97420] transition-all duration-300"
          style={{
            top: rect.top - pad,
            left: rect.left - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
            boxShadow: '0 0 0 9999px rgba(2, 8, 23, 0.45)',
          }}
        />
      ) : (
        <div className="fixed inset-0 bg-slate-950/40" onClick={endTour} aria-hidden />
      )}

      <div
        className={
          card && !finished
            ? 'fixed w-80 animate-in fade-in slide-in-from-left-2 duration-300'
            : 'fixed inset-x-4 bottom-4 mx-auto max-w-md animate-in fade-in slide-in-from-bottom-4 duration-300 sm:bottom-8'
        }
        style={card && !finished ? { top: card.top, left: card.left } : undefined}
      >
        <div className="rounded-2xl border bg-card p-5 shadow-2xl">
          {finished ? (
            <>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F97420]/15">
                <Sparkles className="h-5 w-5 text-[#F97420]" />
              </div>
              <h2 className="mt-3 text-lg font-bold">You are ready</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                The checklist on your dashboard shows what to do next, and ticks itself off as you go. You can replay this tour from Settings.
              </p>
              <div className="mt-4 flex justify-end">
                <Button onClick={endTour}>Done</Button>
              </div>
            </>
          ) : step ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
                  <step.icon className="h-5 w-5 text-primary" />
                </div>
                <button type="button" onClick={endTour} className="rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label="Skip the tour">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <h2 className="mt-3 text-lg font-bold">{step.title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
              <div className="mt-4 flex items-center justify-between gap-2">
                <div className="flex gap-1" aria-label={`Step ${tourStep + 1} of ${TOUR_STEPS.length}`}>
                  {TOUR_STEPS.map((_, index) => (
                    <span key={index} className={`h-1.5 rounded-full transition-all ${index === tourStep ? 'w-5 bg-primary' : 'w-1.5 bg-muted-foreground/30'}`} />
                  ))}
                </div>
                <div className="flex gap-1">
                  {tourStep > 0 && (
                    <Button variant="ghost" size="icon" onClick={previousStep} aria-label="Back">
                      <ArrowLeft className="h-4 w-4" />
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={step.href} onClick={endTour}>
                      Open
                    </Link>
                  </Button>
                  <Button size="sm" onClick={nextStep}>
                    {tourStep === TOUR_STEPS.length - 1 ? 'Finish' : 'Next'}
                    <ArrowRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
