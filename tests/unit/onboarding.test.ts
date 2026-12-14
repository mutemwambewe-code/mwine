import { describe, expect, test } from 'bun:test';
import {
  buildTenantPortalSignInUrl,
  buildTenantWelcomeMessage,
  ownerWelcomeStorageKey,
  tenantWelcomeStorageKey,
} from '@/lib/onboarding';

describe('tenant onboarding links and welcome messages', () => {
  test('builds tenant SMS sign-in URL with normalized phone and no sensitive IDs', () => {
    expect(buildTenantPortalSignInUrl('https://assetta.site/', '0977 123 456')).toBe(
      'https://assetta.site/login?mode=tenant&phone=%2B260977123456'
    );
    expect(buildTenantPortalSignInUrl('http://localhost:3000', '')).toBe(
      'http://localhost:3000/login?mode=tenant'
    );
  });

  test('formats adaptive welcome message without duplicating the unit prefix', () => {
    const msg = buildTenantWelcomeMessage({
      tenantName: 'Chanda Mwila',
      propertyName: 'UNZA View Boarding House',
      unitLabel: 'Room 4',
      unitSingular: 'Room',
      baseOrigin: 'https://assetta.site',
      phone: '0977123456',
    });

    expect(msg).toContain('Hello Chanda, welcome to UNZA View Boarding House (Room 4).');
    expect(msg).not.toContain('Room Room 4');
    expect(msg).toContain('https://assetta.site/login?mode=tenant&phone=%2B260977123456');
  });

  test('builds stable storage keys for owner setup and tenant portal welcome guide', () => {
    expect(ownerWelcomeStorageKey('uid_123')).toBe('mwine_owner_welcome_v1:uid_123');
    expect(tenantWelcomeStorageKey('Chanda Mwila', 'Kabulonga Gardens')).toBe(
      'mwine_portal_welcome_v1:chanda-mwila:kabulonga-gardens'
    );
  });
});
