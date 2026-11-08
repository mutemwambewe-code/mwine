import { describe, expect, test } from 'bun:test';
import { displayPhone, phoneKey, phoneVariants } from '@/lib/phone';

describe('phoneKey', () => {
  test.each([
    ['+260 97 123 4567', '+260971234567'],
    ['260971234567', '+260971234567'],
    ['0971234567', '+260971234567'],
    ['097-123-4567', '+260971234567'],
    ['971234567', '+260971234567'],
    ['00260971234567', '+260971234567'],
    ['+44 20 7946 0958', '+442079460958'],
  ])('%s becomes %s', (input, expected) => {
    expect(phoneKey(input)).toBe(expected);
  });

  test.each([[''], ['not a number'], ['12345'], ['1234567890123456']])('rejects %p', (input) => {
    expect(phoneKey(input)).toBe('');
  });

  test('rejects values that are not text', () => {
    expect(phoneKey(971234567)).toBe('');
    expect(phoneKey(null)).toBe('');
    expect(phoneKey(undefined)).toBe('');
  });
});

describe('phoneVariants', () => {
  test('lists the stored forms of a Zambian number', () => {
    expect(phoneVariants('+260971234567')).toEqual(['+260971234567', '260971234567', '0971234567', '971234567']);
  });

  test('keeps other countries as they are', () => {
    expect(phoneVariants('+442079460958')).toEqual(['+442079460958']);
  });

  test('returns nothing for an empty key', () => {
    expect(phoneVariants('')).toEqual([]);
  });
});

test('displayPhone spaces Zambian numbers and leaves others alone', () => {
  expect(displayPhone('+260971234567')).toBe('+260 97 123 4567');
  expect(displayPhone('+254712345678')).toBe('+254712345678');
});
