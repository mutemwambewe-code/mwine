import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  APPLICATION_STATUSES,
  COMPLAINT_CATEGORIES,
  MAINTENANCE_CATEGORIES,
  REFERENCE_ALPHABET,
  TICKET_STATUSES,
  categoriesFor,
  isPublicToken,
  isReference,
} from '@/lib/qr/shared';

describe('isPublicToken', () => {
  test('accepts 22 base64url characters (128 bits)', () => {
    expect(isPublicToken('AbCdEfGhIjKlMnOpQrSt_-')).toBe(true);
  });

  test.each([
    ['too short', 'AbCdEfGhIjKlMnOpQrSt_'],
    ['too long', 'AbCdEfGhIjKlMnOpQrSt_-x'],
    ['standard base64', 'AbCdEfGhIjKlMnOpQrSt+/'],
    ['padding', 'AbCdEfGhIjKlMnOpQrS=='],
    ['a path', '../../users/abcdefghij'],
  ])('rejects %s', (_name, value) => {
    expect(isPublicToken(value)).toBe(false);
  });

  test('rejects values that are not text', () => {
    expect(isPublicToken(undefined)).toBe(false);
    expect(isPublicToken(['AbCdEfGhIjKlMnOpQrSt_-'])).toBe(false);
  });
});

describe('isReference', () => {
  test('accepts the AST format', () => {
    expect(isReference('AST-4F7K2')).toBe(true);
  });

  test('rejects letters and digits that are easy to misread', () => {
    for (const confusing of ['0', 'O', '1', 'I', 'L']) {
      expect(REFERENCE_ALPHABET).not.toContain(confusing);
      expect(isReference(`AST-${confusing}F7K2`)).toBe(false);
    }
  });

  test('rejects other shapes', () => {
    expect(isReference('ast-4f7k2')).toBe(false);
    expect(isReference('AST-4F7K')).toBe(false);
    expect(isReference('XYZ-4F7K2')).toBe(false);
  });
});

describe('categories', () => {
  test('each kind has its own list, ending with Other', () => {
    expect(categoriesFor('maintenance')).toBe(MAINTENANCE_CATEGORIES);
    expect(categoriesFor('complaint')).toBe(COMPLAINT_CATEGORIES);
    expect(MAINTENANCE_CATEGORIES.at(-1)).toBe('Other');
    expect(COMPLAINT_CATEGORIES.at(-1)).toBe('Other');
  });
});

describe('firestore.rules agrees with the code', () => {
  const rules = readFileSync(join(import.meta.dir, '..', '..', 'firestore.rules'), 'utf8');
  const asRulesList = (values: readonly string[]) => `[${values.map((value) => `'${value}'`).join(', ')}]`;

  test('ticket statuses', () => {
    expect(rules).toContain(asRulesList(TICKET_STATUSES));
  });

  test('application statuses', () => {
    expect(rules).toContain(asRulesList(APPLICATION_STATUSES));
  });
});
