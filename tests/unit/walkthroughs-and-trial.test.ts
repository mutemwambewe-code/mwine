import { describe, expect, test } from 'bun:test';
import { propertyVocabulary } from '@/lib/property-vocabulary';
import {
  WALKTHROUGH_ORDER,
  getWalkthrough,
  listWalkthroughs,
  markWalkthroughCompleted,
  nextUnfinishedWalkthrough,
  readCompletedWalkthroughs,
} from '@/lib/walkthroughs';
import {
  currentTrialCheckinMilestone,
  readTrialCheckinState,
  recordTrialCheckinHandled,
  shouldShowTrialCheckin,
  trialDaysRemaining,
} from '@/lib/trial-feedback';

describe('data-driven walkthroughs', () => {
  test('defines all five core walkthroughs as pure data', () => {
    const items = listWalkthroughs(propertyVocabulary('Apartment Complex'));
    expect(items.map((i) => i.id)).toEqual([...WALKTHROUGH_ORDER]);
    for (const item of items) {
      expect(item.steps.length).toBeGreaterThanOrEqual(2);
      for (const step of item.steps) {
        expect(step.target.length).toBeGreaterThan(0);
        expect(step.title.length).toBeGreaterThan(0);
        expect(step.message.length).toBeGreaterThan(0);
      }
    }
  });

  test('adapts bubble wording to the chosen property type', () => {
    const boarding = getWalkthrough('add-property', propertyVocabulary('Boarding House'));
    expect(boarding.summary).toContain('rooms');
    expect(boarding.steps[1].message).toContain('rooms');

    const offices = getWalkthrough('share-qr', propertyVocabulary('Office Building'));
    expect(offices.steps[0].message).toContain('offices');

    const shops = getWalkthrough('add-tenant', propertyVocabulary('Shopping Complex'));
    expect(shops.steps[0].message).toContain('shop');
  });

  test('tracks completed walkthroughs and picks the next unfinished one', () => {
    expect(readCompletedWalkthroughs(['add-property', 'unknown', 'add-property'])).toEqual(['add-property']);
    let done = readCompletedWalkthroughs([]);
    expect(nextUnfinishedWalkthrough(done)).toBe('add-property');
    done = markWalkthroughCompleted(done, 'add-property');
    expect(nextUnfinishedWalkthrough(done)).toBe('add-tenant');
    for (const id of WALKTHROUGH_ORDER) done = markWalkthroughCompleted(done, id);
    expect(nextUnfinishedWalkthrough(done)).toBeNull();
  });
});

describe('5-day trial feedback loop', () => {
  const start = '2026-11-01T09:00:00.000Z';
  const end = '2026-11-15T09:00:00.000Z';
  const day = (n: number) => new Date(Date.parse(start) + n * 24 * 60 * 60 * 1000 + 60_000);

  test('stays quiet before Day 5, checks in at Day 5 and Day 10, and stops after trial end', () => {
    expect(currentTrialCheckinMilestone(start, end, day(0))).toBeNull();
    expect(currentTrialCheckinMilestone(start, end, day(4))).toBeNull();
    expect(currentTrialCheckinMilestone(start, end, day(5))).toBe(5);
    expect(currentTrialCheckinMilestone(start, end, day(9))).toBe(5);
    expect(currentTrialCheckinMilestone(start, end, day(10))).toBe(10);
    expect(currentTrialCheckinMilestone(start, end, day(13))).toBe(10);
    expect(currentTrialCheckinMilestone(start, end, day(14))).toBeNull();
  });

  test('dismissing Day 5 waits until Day 10, and handling Day 10 silences the rest of the trial', () => {
    let state = readTrialCheckinState(null);
    expect(shouldShowTrialCheckin(state, start, end, day(5))).toBe(5);

    // Dismiss on Day 5
    state = recordTrialCheckinHandled(state, 5, day(5));
    expect(shouldShowTrialCheckin(state, start, end, day(6))).toBeNull();
    expect(shouldShowTrialCheckin(state, start, end, day(9))).toBeNull();

    // Re-appears on Day 10
    expect(shouldShowTrialCheckin(state, start, end, day(10))).toBe(10);

    // Answered on Day 10
    state = recordTrialCheckinHandled(state, 10, day(10), 'great');
    expect(state.lastSentiment).toBe('great');
    expect(shouldShowTrialCheckin(state, start, end, day(11))).toBeNull();
    expect(shouldShowTrialCheckin(state, start, end, day(13))).toBeNull();
  });

  test('reads damaged saved state defensively and counts remaining trial days', () => {
    expect(readTrialCheckinState('corrupted')).toEqual({ lastHandledMilestone: 0 });
    expect(readTrialCheckinState({ lastHandledMilestone: -5, lastSentiment: 'invalid' })).toEqual({
      lastHandledMilestone: 0,
    });
    expect(trialDaysRemaining(end, day(11))).toBe(3);
    expect(trialDaysRemaining(end, day(15))).toBe(0);
  });
});
