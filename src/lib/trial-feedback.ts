/**
 * Pure schedule logic for Mwine's 5-day trial feedback loop and trial/grace banners.
 *
 * During the 14-day free trial, Mwine checks in gently about every 5 days
 * (Day 5 and Day 10) with a dismissible card—never a blocking pop-up.
 * Dismissing a check-in silences it until the next 5-day mark.
 */

export const TRIAL_CHECKIN_INTERVAL_DAYS = 5;
export const TRIAL_CHECKIN_MILESTONES = [5, 10] as const;
export const TRIAL_ENDING_NOTICE_DAYS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

export type TrialSentiment = 'great' | 'okay' | 'needs_work';

export type TrialCheckinState = {
  /** Highest 5-day milestone (e.g. 5 or 10) the user already answered or dismissed. */
  lastHandledMilestone: number;
  lastSentiment?: TrialSentiment;
  handledAt?: string;
};

export function readTrialCheckinState(raw: unknown): TrialCheckinState {
  if (!raw || typeof raw !== 'object') return { lastHandledMilestone: 0 };
  const obj = raw as Record<string, unknown>;
  const milestone = typeof obj.lastHandledMilestone === 'number' && Number.isFinite(obj.lastHandledMilestone)
    ? Math.max(0, Math.floor(obj.lastHandledMilestone))
    : 0;
  const sentiment =
    obj.lastSentiment === 'great' || obj.lastSentiment === 'okay' || obj.lastSentiment === 'needs_work'
      ? obj.lastSentiment
      : undefined;
  const handledAt = typeof obj.handledAt === 'string' ? obj.handledAt : undefined;
  return { lastHandledMilestone: milestone, ...(sentiment ? { lastSentiment: sentiment } : {}), ...(handledAt ? { handledAt } : {}) };
}

export function recordTrialCheckinHandled(
  state: TrialCheckinState,
  milestone: number,
  now: Date,
  sentiment?: TrialSentiment
): TrialCheckinState {
  return {
    lastHandledMilestone: Math.max(state.lastHandledMilestone, milestone),
    ...(sentiment ? { lastSentiment: sentiment } : state.lastSentiment ? { lastSentiment: state.lastSentiment } : {}),
    handledAt: now.toISOString(),
  };
}

/**
 * Returns the active 5-day check-in milestone (5 or 10) if the user is currently
 * in their free trial and has reached at least Day 5; otherwise null.
 */
export function currentTrialCheckinMilestone(
  trialStartIso: string | null | undefined,
  trialEndIso: string | null | undefined,
  now: Date
): number | null {
  if (!trialStartIso || !trialEndIso) return null;
  const start = new Date(trialStartIso).getTime();
  const end = new Date(trialEndIso).getTime();
  const current = now.getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || current >= end || current < start) return null;

  const elapsedDays = Math.floor((current - start) / DAY_MS);
  let active: number | null = null;
  for (const mark of TRIAL_CHECKIN_MILESTONES) {
    if (elapsedDays >= mark) active = mark;
  }
  return active;
}

/** True when a 5-day check-in card should appear (never repeats until the next 5-day mark). */
export function shouldShowTrialCheckin(
  state: TrialCheckinState,
  trialStartIso: string | null | undefined,
  trialEndIso: string | null | undefined,
  now: Date
): number | null {
  const milestone = currentTrialCheckinMilestone(trialStartIso, trialEndIso, now);
  if (milestone === null) return null;
  return milestone > state.lastHandledMilestone ? milestone : null;
}

export function trialDaysRemaining(trialEndIso: string | null | undefined, now: Date): number | null {
  if (!trialEndIso) return null;
  const end = new Date(trialEndIso).getTime();
  if (Number.isNaN(end)) return null;
  return Math.max(0, Math.ceil((end - now.getTime()) / DAY_MS));
}
