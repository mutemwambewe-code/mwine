import { expect, test } from 'bun:test';
import { whatsappLink } from '@/lib/whatsapp';

test('builds a chat link from any common phone format, with the message encoded', () => {
  expect(whatsappLink('0971 234 567', 'Rent due 5 Dec & thanks')).toBe('https://wa.me/260971234567?text=Rent%20due%205%20Dec%20%26%20thanks');
  expect(whatsappLink('+254712345678', 'Hi')).toBe('https://wa.me/254712345678?text=Hi');
});

test('no link without a usable number', () => {
  expect(whatsappLink('', 'Hi')).toBeNull();
  expect(whatsappLink('call me', 'Hi')).toBeNull();
});
