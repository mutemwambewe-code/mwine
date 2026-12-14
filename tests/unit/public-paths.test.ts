import { describe, expect, test } from 'bun:test';
import { isPublicPath } from '@/lib/public-paths';

describe('isPublicPath', () => {
  test.each(['/privacy', '/terms', '/refunds', '/portal', '/q', '/q/AbCdEfGhIjKlMnOpQrSt_-', '/track', '/track/AbCdEfGhIjKlMnOpQrSt_-'])('%s is public', (path) => {
    expect(isPublicPath(path)).toBe(true);
  });

  test.each(['/', '/dashboard', '/login', '/quote', '/q-and-a', '/tracking', '/privacy-old', '/terms-old', '/properties/q/x', '/billing'])(
    '%s is not public',
    (path) => {
      expect(isPublicPath(path)).toBe(false);
    }
  );

  test('a missing path is not public', () => {
    expect(isPublicPath(null)).toBe(false);
    expect(isPublicPath(undefined)).toBe(false);
  });
});
