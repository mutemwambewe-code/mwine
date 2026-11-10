/**
 * When to ask an account holder for feedback. Pure, so it is unit-tested.
 *
 * Modelled on how mature products run in-app surveys (relationship NPS, app
 * review prompts): never in someone's first weeks, never twice in a session,
 * a long rest after they answer, a shorter one after "not now", a longer one
 * if they keep saying no, and a hard limit a year. Feedback can be sent any
 * time from Settings, so the prompt can afford to be rare.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

/** First ask: once the account is this old and has been opened this many times. */
export const FEEDBACK_MIN_ACCOUNT_DAYS = 14;
export const FEEDBACK_MIN_SESSIONS = 5;
/** Rest after an answer, after "not now", and after saying "not now" twice in a row. */
export const FEEDBACK_REST_AFTER_ANSWER_DAYS = 90;
export const FEEDBACK_REST_AFTER_DISMISS_DAYS = 30;
export const FEEDBACK_REST_AFTER_REPEATED_DISMISS_DAYS = 180;
/** At most this many asks in any 365 days. */
export const FEEDBACK_MAX_PER_YEAR = 3;
/** Wait this long into a session before asking, so it never greets people. */
export const FEEDBACK_SESSION_DELAY_MS = 90_000;

export type FeedbackState = {
  sessions: number;
  /** ISO times the prompt was shown, newest last (kept to a year). */
  shown: string[];
  /** No prompt before this time (ISO). */
  restUntil: string | null;
  /** "Not now" answers in a row since the last real answer. */
  dismissStreak: number;
};

export const EMPTY_FEEDBACK_STATE: FeedbackState = { sessions: 0, shown: [], restUntil: null, dismissStreak: 0 };

export function readFeedbackState(raw: unknown): FeedbackState {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<FeedbackState>;
  return {
    sessions: Number.isInteger(data.sessions) && (data.sessions as number) > 0 ? (data.sessions as number) : 0,
    shown: Array.isArray(data.shown) ? data.shown.filter((t): t is string => typeof t === 'string' && !Number.isNaN(Date.parse(t))) : [],
    restUntil: typeof data.restUntil === 'string' && !Number.isNaN(Date.parse(data.restUntil)) ? data.restUntil : null,
    dismissStreak: Number.isInteger(data.dismissStreak) && (data.dismissStreak as number) > 0 ? (data.dismissStreak as number) : 0,
  };
}

/** Whether to ask in this session. `accountCreated` is when the account was made. */
export function shouldAskForFeedback(state: FeedbackState, accountCreated: Date | null, now: Date): boolean {
  if (!accountCreated || now.getTime() - accountCreated.getTime() < FEEDBACK_MIN_ACCOUNT_DAYS * DAY_MS) return false;
  if (state.sessions < FEEDBACK_MIN_SESSIONS) return false;
  if (state.restUntil && Date.parse(state.restUntil) > now.getTime()) return false;
  const lastYear = state.shown.filter((t) => now.getTime() - Date.parse(t) < 365 * DAY_MS);
  return lastYear.length < FEEDBACK_MAX_PER_YEAR;
}

export function recordSession(state: FeedbackState): FeedbackState {
  return { ...state, sessions: state.sessions + 1 };
}

export function recordShown(state: FeedbackState, now: Date): FeedbackState {
  const shown = [...state.shown, now.toISOString()].filter((t) => now.getTime() - Date.parse(t) < 365 * DAY_MS).slice(-10);
  return { ...state, shown };
}

export function recordAnswer(state: FeedbackState, outcome: 'answered' | 'dismissed', now: Date): FeedbackState {
  const dismissStreak = outcome === 'dismissed' ? state.dismissStreak + 1 : 0;
  const days =
    outcome === 'answered'
      ? FEEDBACK_REST_AFTER_ANSWER_DAYS
      : dismissStreak >= 2
        ? FEEDBACK_REST_AFTER_REPEATED_DISMISS_DAYS
        : FEEDBACK_REST_AFTER_DISMISS_DAYS;
  return { ...state, dismissStreak, restUntil: new Date(now.getTime() + days * DAY_MS).toISOString() };
}
