'use server';

import { getAdminDb } from '@/lib/firebase-admin';
import {
  DEFAULT_INVOICE_BRANDING,
  isValidLogoDataUrl,
  sanitizeInvoiceBranding,
  type InvoiceBranding,
} from '@/lib/invoice-branding';
import { planIncludes } from '@/lib/pricing';
import { verifyIdToken } from '@/lib/server-auth';
import { planAccess } from '@/lib/subscription-access';
import { billingProfileRef } from '@/lib/usage';

const INVOICE_BRANDING_COLLECTION = 'invoice_branding';

export async function getInvoiceBranding(idToken: string): Promise<{
  ok: boolean;
  branding: InvoiceBranding;
  canCustomise: boolean;
  message?: string;
}> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded) {
    return { ok: false, branding: DEFAULT_INVOICE_BRANDING, canCustomise: false, message: 'Please sign in again.' };
  }

  const db = getAdminDb();
  const [userSnap, billingSnap, brandSnap] = await Promise.all([
    db.collection('users').doc(decoded.uid).get(),
    billingProfileRef(db, decoded.uid).get(),
    db.collection(INVOICE_BRANDING_COLLECTION).doc(decoded.uid).get(),
  ]);

  const access = planAccess(userSnap.data(), billingSnap.data()?.tier);
  const canCustomise = planIncludes(access, 'invoiceBranding');
  const branding = brandSnap.exists ? sanitizeInvoiceBranding(brandSnap.data()) : DEFAULT_INVOICE_BRANDING;

  return { ok: true, branding, canCustomise };
}

export async function saveInvoiceBranding(
  idToken: string,
  draft: unknown
): Promise<{ ok: boolean; branding?: InvoiceBranding; message: string }> {
  const decoded = await verifyIdToken(idToken);
  if (!decoded) return { ok: false, message: 'Please sign in again.' };

  const rawLogo = (draft as Partial<InvoiceBranding> | null)?.logoDataUrl;
  if (rawLogo && !isValidLogoDataUrl(rawLogo)) {
    return { ok: false, message: 'Logo must be a compressed PNG or JPG image under 120 KB.' };
  }

  const db = getAdminDb();
  const [userSnap, billingSnap] = await Promise.all([
    db.collection('users').doc(decoded.uid).get(),
    billingProfileRef(db, decoded.uid).get(),
  ]);

  const access = planAccess(userSnap.data(), billingSnap.data()?.tier);
  if (!planIncludes(access, 'invoiceBranding')) {
    return { ok: false, message: 'Custom invoice branding is included on Mwine Pro and Portfolio plans.' };
  }

  const branding = sanitizeInvoiceBranding(draft);
  await db
    .collection(INVOICE_BRANDING_COLLECTION)
    .doc(decoded.uid)
    .set({ ...branding, updatedAt: new Date().toISOString() });

  return { ok: true, branding, message: 'Invoice branding saved.' };
}
