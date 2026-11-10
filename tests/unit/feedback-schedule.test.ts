import { describe, expect, test } from 'bun:test';
import {
  FEEDBACK_MAX_PER_YEAR,
  FEEDBACK_MIN_SESSIONS,
  EMPTY_FEEDBACK_STATE,
  readFeedbackState,
  recordAnswer,
  recordShown,
  shouldAskForFeedback,
  type FeedbackState,
} from '@/lib/feedback-schedule';

const DAY = 86_400_000;
const NOW = new Date('2026-11-09T10:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);
const later = (n: number) => new Date(NOW.getTime() + n * DAY);
const ready: FeedbackState = { ...EMPTY_FEEDBACK_STATE, sessions: FEEDBACK_MIN_SESSIONS };

describe('when to ask for feedback', () => {
  test('never in the first two weeks, or before a few visits', () => {
    expect(shouldAskForFeedback(ready, daysAgo(13), NOW)).toBe(false);
    expect(shouldAskForFeedback({ ...ready, sessions: FEEDBACK_MIN_SESSIONS - 1 }, daysAgo(60), NOW)).toBe(false);
    expect(shouldAskForFeedback(ready, daysAgo(14), NOW)).toBe(true);
    expect(shouldAskForFeedback(ready, null, NOW)).toBe(false);
  });

  test('rests 90 days after an answer, 30 after "not now", 180 after two in a row', () => {
    const answered = recordAnswer(ready, 'answered', NOW);
    expect(shouldAskForFeedback(answered, daysAgo(100), later(89))).toBe(false);
    expect(shouldAskForFeedback(answered, daysAgo(100), later(91))).toBe(true);

    const once = recordAnswer(ready, 'dismissed', NOW);
    expect(shouldAskForFeedback(once, daysAgo(100), later(29))).toBe(false);
    expect(shouldAskForFeedback(once, daysAgo(100), later(31))).toBe(true);

    const twice = recordAnswer(once, 'dismissed', later(31));
    expect(shouldAskForFeedback(twice, daysAgo(100), later(31 + 179))).toBe(false);
    expect(shouldAskForFeedback(twice, daysAgo(100), later(31 + 181))).toBe(true);
  });

  test('an answer resets the "not now" streak', () => {
    expect(recordAnswer(recordAnswer(ready, 'dismissed', NOW), 'answered', NOW).dismissStreak).toBe(0);
  });

  test(`at most ${FEEDBACK_MAX_PER_YEAR} asks in a year`, () => {
    let state = ready;
    for (let i = 0; i < FEEDBACK_MAX_PER_YEAR; i++) state = recordShown(state, daysAgo(300 - i * 10));
    expect(shouldAskForFeedback(state, daysAgo(400), NOW)).toBe(false);
    expect(shouldAskForFeedback(state, daysAgo(400), later(70))).toBe(true);
  });

  test('a damaged saved state is read safely', () => {
    expect(readFeedbackState({ sessions: 'x', shown: ['bad', 7], restUntil: 'never', dismissStreak: -2 })).toEqual(EMPTY_FEEDBACK_STATE);
    expect(readFeedbackState('nonsense')).toEqual(EMPTY_FEEDBACK_STATE);
  });
});
