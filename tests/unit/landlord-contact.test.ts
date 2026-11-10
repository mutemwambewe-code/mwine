import { describe, expect, test } from 'bun:test';
import { checkLandlordContact, landlordContactHtml, landlordContactLines, resolveLandlordContact } from '@/lib/landlord-contact';

describe('landlord contact', () => {
  test('typed details are cleaned, and phones normalised', () => {
    const check = checkLandlordContact({ businessName: '  Mwila   Properties ', phone: '0971 234 567', email: 'Office@Mwila.co.zm ', address: 'Plot 12\n<Leopards Hill>', hours: '' });
    expect(check).toEqual({ ok: true, value: { businessName: 'Mwila Properties', phone: '+260971234567', email: 'office@mwila.co.zm', address: 'Plot 12 Leopards Hill', hours: '' } });
  });

  test('a bad phone or email is refused with the field named', () => {
    expect(checkLandlordContact({ phone: 'call me' })).toMatchObject({ ok: false, field: 'phone' });
    expect(checkLandlordContact({ email: 'not-an-email' })).toMatchObject({ ok: false, field: 'email' });
  });

  test('blanks fall back to the account', () => {
    expect(resolveLandlordContact(null, { name: 'Chanda Mwila', phone: '0977000111', email: 'chanda@example.com' })).toEqual({
      name: 'Chanda Mwila',
      phone: '+260977000111',
      email: 'chanda@example.com',
    });
    expect(resolveLandlordContact({ businessName: 'Mwila Properties', phone: '0966111222' }, { name: 'Chanda', email: 'c@example.com' })).toEqual({
      name: 'Mwila Properties',
      phone: '+260966111222',
      email: 'c@example.com',
    });
  });

  test('the email panel escapes everything and links phone and email', () => {
    const html = landlordContactHtml({ name: '<b>Evil</b>', phone: '+260971234567', email: 'a@b.co', address: '<script>x</script>' });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>Evil');
    expect(html).toContain('tel:+260971234567');
    expect(html).toContain('+260 97 123 4567');
    expect(html).toContain('mailto:a@b.co');
    expect(landlordContactHtml({ name: 'Only a name' })).toBe('');
  });

  test('PDF lines', () => {
    expect(landlordContactLines({ name: 'X', phone: '+260971234567', hours: 'Weekdays' })).toEqual(['Phone: +260 97 123 4567', 'Hours: Weekdays']);
  });
});
