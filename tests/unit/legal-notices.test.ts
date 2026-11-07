import { describe, expect, test } from 'bun:test';
import { privacyLinkForSms, smsRightsNotice, tenantRightsFooterHtml, withFirstSmsNotice } from '@/lib/legal/notices';
import { smsParts } from '@/lib/pricing';
import { APPLICATION_RETENTION_DAYS, QR_RECORD_RETENTION_DAYS } from '@/lib/qr/shared';
import { COMPANY, LEGAL_VERSION, supplierLine } from '@/lib/legal/company';
import { routingExpiry } from '@/lib/sms-routing';

describe('the first SMS to a tenant carries the data-rights notice (s61(5))', () => {
  test('added on its own line when the tenant has not had it', () => {
    expect(withFirstSmsNotice('Rent is due on Friday.', false)).toBe(`Rent is due on Friday.\n${smsRightsNotice()}`);
  });

  test('left off once the tenant has had it', () => {
    expect(withFirstSmsNotice('Rent is due on Friday.', true)).toBe('Rent is due on Friday.');
  });

  test('links to the privacy page without the scheme, to save characters', () => {
    expect(privacyLinkForSms()).toMatch(/^[a-z0-9.-]+(:\d+)?\/privacy$/);
  });

  test('stays in the GSM alphabet, so it is charged at the cheaper rate', () => {
    const plain = 'Rent of K2,500 is due on 1 December. Thank you.';
    expect(smsParts(withFirstSmsNotice(plain, false))).toBe(1);
  });
});

describe('tenant email footer', () => {
  test("names the landlord and escapes what they typed", () => {
    const html = tenantRightsFooterHtml('<b>Kabwe</b> & Sons');
    expect(html).toContain('&lt;b&gt;Kabwe&lt;/b&gt; &amp; Sons keeps your details');
    expect(html).toContain('/privacy');
  });

  test('falls back to a neutral name', () => {
    expect(tenantRightsFooterHtml('')).toContain('Your property manager keeps your details');
  });
});

describe('retention follows section 51 (at least a year after the purpose ends)', () => {
  test('applications last 18 months', () => {
    expect(APPLICATION_RETENTION_DAYS).toBeGreaterThanOrEqual(365 + 90);
  });

  test('QR bookkeeping and SMS routing records last over a year', () => {
    expect(QR_RECORD_RETENTION_DAYS).toBeGreaterThan(365);
    const now = Date.UTC(2026, 10, 7);
    expect(routingExpiry(now).getTime() - now).toBeGreaterThan(365 * 24 * 60 * 60 * 1000);
  });
});

describe('legal configuration', () => {
  test('the version is a date', () => {
    expect(LEGAL_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('the supplier line leaves blanks out', () => {
    expect(supplierLine()).not.toContain(', ,');
    expect(supplierLine().startsWith(COMPANY.legalName || COMPANY.tradingName)).toBe(true);
  });
});
