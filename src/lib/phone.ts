/**
 * One spelling for a phone number, so numbers typed as 0971 234 567,
 * 260971234567 or +260 97 123 4567 all match. Zambian local forms get +260.
 * Returns '' when the input is not a plausible phone number.
 */
export function phoneKey(input: unknown): string {
  if (typeof input !== 'string') return '';
  let digits = input.replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('0')) digits = `260${digits.slice(1)}`;
  else if (digits.length === 9) digits = `260${digits}`;
  return /^\d{8,15}$/.test(digits) ? `+${digits}` : '';
}

/** Common ways a Zambian number is stored, for exact-match lookups. */
export function phoneVariants(key: string): string[] {
  if (!key.startsWith('+260') || key.length !== 13) return key ? [key] : [];
  const local = key.slice(4);
  return [key, key.slice(1), `0${local}`, local];
}

/** +260971234567 as +260 97 123 4567, for reading aloud; other numbers as they are. */
export function displayPhone(phone: string): string {
  const zambian = /^\+260(\d{2})(\d{3})(\d{4})$/.exec(phone);
  return zambian ? `+260 ${zambian[1]} ${zambian[2]} ${zambian[3]}` : phone;
}
