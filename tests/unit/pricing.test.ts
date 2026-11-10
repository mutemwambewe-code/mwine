import { describe, expect, test } from 'bun:test';
import { DEFAULT_PLAN, METERED_FEATURES, parsePlan, quotePlan, recommendedSms } from '@/lib/pricing';

const sms = METERED_FEATURES.find((feature) => feature.key === 'sms')!.options.filter((option) => option.quantity > 0);
const perText = (quantity: number) => sms.find((option) => option.quantity === quantity)!.price / quantity;

describe('SMS bundles', () => {
  test('start small, at 50 texts for K49', () => {
    expect(sms[0]).toEqual({ quantity: 50, price: 49 });
    expect(sms.map((option) => option.quantity)).toEqual([50, 150, 300, 500, 1000, 2000, 5000, 20000]);
  });

  test('a bigger bundle never costs more per text', () => {
    for (let i = 1; i < sms.length; i++) expect(perText(sms[i].quantity)).toBeLessThanOrEqual(perText(sms[i - 1].quantity));
  });

  test('no bundle under 1,000 costs less per text than the 500 bundle', () => {
    for (const option of sms.filter((candidate) => candidate.quantity < 1000)) {
      expect(perText(option.quantity)).toBeGreaterThanOrEqual(perText(500));
    }
  });

  test('the suggestion is the smallest bundle with two texts a unit', () => {
    expect(recommendedSms(1)).toBe(50);
    expect(recommendedSms(20)).toBe(50);
    expect(recommendedSms(26)).toBe(150);
    expect(recommendedSms(100)).toBe(300);
    expect(recommendedSms(400)).toBe(1000);
    expect(recommendedSms(50000)).toBe(20000);
  });

  test('the default plan uses the suggested bundle', () => {
    expect(DEFAULT_PLAN.sms).toBe(recommendedSms(DEFAULT_PLAN.units));
  });

  test('the server accepts the new bundles and prices them', () => {
    const plan = parsePlan({ tier: 'pro', units: 10, sms: 150, email: 500, cycle: 'monthly' });
    expect(plan).not.toBeNull();
    expect(quotePlan(plan!).lines).toContainEqual({ label: '150 SMS', amount: 129 });
    expect(parsePlan({ tier: 'pro', units: 10, sms: 100, email: 500, cycle: 'monthly' })).toBeNull();
  });
});
