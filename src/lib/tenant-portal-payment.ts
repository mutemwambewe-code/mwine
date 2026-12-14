/**
 * Simple provider interface for tenant-initiated mobile money rent payments.
 *
 * Kept behind a clean adapter and feature flag until Lenco's direct landlord
 * rent-collection flow and fee settlement are confirmed. While disabled, the
 * Pay screen displays the landlord's direct mobile money and bank details.
 */

export type TenantPaymentIntent = {
  ownerUid: string;
  tenantId: string;
  amountKwacha: number;
  tenantName: string;
  propertyName: string;
  unitLabel: string;
};

export type TenantPaymentInitiation =
  | { ok: true; reference: string; amountKwacha: number; provider: 'lenco' }
  | { ok: false; message: string };

export interface TenantRentPaymentProvider {
  readonly id: string;
  isAvailable(): boolean;
  initiateRentPayment(intent: TenantPaymentIntent): Promise<TenantPaymentInitiation>;
}

export function isTenantPortalOnlinePayEnabled(): boolean {
  return process.env.NEXT_PUBLIC_TENANT_PORTAL_PAYMENTS_ENABLED === 'true';
}

export const lencoTenantRentProvider: TenantRentPaymentProvider = {
  id: 'lenco',
  isAvailable: () => isTenantPortalOnlinePayEnabled() && Boolean(process.env.NEXT_PUBLIC_LENCO_PUBLIC_KEY),
  async initiateRentPayment() {
    if (!isTenantPortalOnlinePayEnabled()) {
      return {
        ok: false,
        message: 'Direct mobile money checkout is not yet switched on for this property. Please use your landlord’s payment details shown on screen.',
      };
    }
    return {
      ok: false,
      message: 'Online rent collection is being connected. Please pay your landlord directly using the details shown.',
    };
  },
};
