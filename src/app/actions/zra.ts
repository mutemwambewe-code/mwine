'use server';

import type { Firestore } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { getSubscribedUid } from '@/lib/server-auth';
import type { Invoice, Property, SmartInvoiceRecord, Tenant } from '@/lib/types';
import { isCommercial } from '@/lib/zra/rental-tax';
import {
  VSDC_DEVICE_ALREADY_INSTALLED,
  VSDC_DUPLICATE_DATA,
  VSDC_INVOICE_ALREADY_EXISTS,
  VSDC_SUCCESS,
  buildCreditNoteRequest,
  buildSaleRequest,
  buildSaveItemRequest,
  rentItemFor,
  type RentItem,
  type SaleRequest,
} from '@/lib/zra/smart-invoice';
import { isVsdcConfigured, vsdcPost } from '@/lib/zra/vsdc-client';

// These collections have no Firestore rules, so only the server can reach them.
const CONNECTIONS = 'zra_connections';
const DEVICE_CLAIMS = 'zra_device_claims';
const SMART_INVOICES = 'smart_invoices';

/** A request that stalled mid-way may be retried after this long. */
const PENDING_RETRY_MS = 2 * 60 * 1000;

const NOT_ALLOWED = 'You need an active subscription to use Smart Invoice.';
const NOT_CONNECTED = 'Connect your Smart Invoice device first.';

type Connection = {
  tpin: string;
  branchId: string;
  deviceSerial: string;
  taxpayerName: string;
  sdcId: string;
  mrcNo: string;
  registeredItems: string[];
};

type ReceiptData = {
  rcptNo: number;
  intrlData: string;
  rcptSign: string;
  vsdcRcptPbctDate: string;
  sdcId: string;
  mrcNo: string;
  qrCodeUrl: string;
};

export type ZraActionResult = { success: boolean; message: string };

export type SmartInvoiceStatus = {
  configured: boolean;
  connection: Pick<Connection, 'tpin' | 'branchId' | 'taxpayerName' | 'sdcId'> | null;
  invoices: Record<string, SmartInvoiceRecord>;
};

function smartInvoiceRef(db: Firestore, uid: string, invoiceId: string) {
  return db.collection(SMART_INVOICES).doc(`${uid}_${invoiceId}`);
}

function isValidDocumentId(id: unknown): id is string {
  return typeof id === 'string' && /^[\w-]{1,128}$/.test(id);
}

function friendlyError(code: string, message: string): string {
  return code === 'offline' ? message : `ZRA did not accept this request (${code}): ${message}`;
}

async function loadConnection(db: Firestore, uid: string): Promise<Connection | null> {
  const snapshot = await db.collection(CONNECTIONS).doc(uid).get();
  return snapshot.exists ? (snapshot.data() as Connection) : null;
}

export async function getSmartInvoiceStatus(idToken: string): Promise<SmartInvoiceStatus | null> {
  const uid = await getSubscribedUid(idToken);
  if (!uid) return null;

  const db = getAdminDb();
  const [connection, records] = await Promise.all([
    loadConnection(db, uid),
    db.collection(SMART_INVOICES).where('uid', '==', uid).get(),
  ]);

  return {
    configured: isVsdcConfigured(),
    connection: connection && {
      tpin: connection.tpin,
      branchId: connection.branchId,
      taxpayerName: connection.taxpayerName,
      sdcId: connection.sdcId,
    },
    invoices: Object.fromEntries(
      records.docs.map((record) => {
        const data = record.data();
        return [data.invoiceId, data as SmartInvoiceRecord];
      })
    ),
  };
}

/** Registers the landlord's VSDC device. ZRA issues all three values. */
export async function connectSmartInvoice(
  idToken: string,
  input: { tpin: string; branchId: string; deviceSerial: string }
): Promise<ZraActionResult> {
  const uid = await getSubscribedUid(idToken);
  if (!uid) return { success: false, message: NOT_ALLOWED };

  const tpin = String(input?.tpin ?? '').trim();
  const branchId = String(input?.branchId ?? '').trim();
  const deviceSerial = String(input?.deviceSerial ?? '').trim();

  if (!/^\d{10}$/.test(tpin)) return { success: false, message: 'A TPIN has 10 digits.' };
  if (!/^\d{3}$/.test(branchId)) return { success: false, message: 'A branch ID has 3 digits, such as 000.' };
  if (!/^[\w-]{1,100}$/.test(deviceSerial)) return { success: false, message: 'Enter the device serial from the ZRA portal.' };

  const db = getAdminDb();

  // A device signs invoices for its TPIN, so it may only ever belong to one account.
  const claimRef = db.collection(DEVICE_CLAIMS).doc(`${tpin}_${branchId}_${deviceSerial}`);
  const claimed = await db.runTransaction(async (tx) => {
    const claim = await tx.get(claimRef);
    if (claim.exists && claim.data()?.uid !== uid) return false;
    tx.set(claimRef, { uid, claimedAt: new Date().toISOString() });
    return true;
  });
  if (!claimed) return { success: false, message: 'This device is linked to another Assetta account.' };

  const response = await vsdcPost<{ info?: Record<string, string> } & Record<string, string>>(
    '/initializer/selectInitInfo',
    { tpin, bhfId: branchId, dvcSrlNo: deviceSerial }
  );

  const alreadyInstalled = response.resultCd === VSDC_DEVICE_ALREADY_INSTALLED;
  if (response.resultCd !== VSDC_SUCCESS && !alreadyInstalled) {
    return { success: false, message: friendlyError(response.resultCd, response.resultMsg) };
  }

  const info = response.data?.info ?? response.data ?? {};
  const connectionRef = db.collection(CONNECTIONS).doc(uid);
  const existing = await connectionRef.get();

  await connectionRef.set(
    {
      tpin,
      branchId,
      deviceSerial,
      taxpayerName: info.taxprNm ?? existing.data()?.taxpayerName ?? '',
      sdcId: info.sdcId ?? existing.data()?.sdcId ?? '',
      mrcNo: info.mrcNo ?? existing.data()?.mrcNo ?? '',
      registeredItems: existing.data()?.registeredItems ?? [],
      connectedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  return { success: true, message: 'Your Smart Invoice device is connected.' };
}

/** ZRA requires an item to be registered before it can appear on an invoice. */
async function ensureItemRegistered(db: Firestore, uid: string, connection: Connection, item: RentItem): Promise<string | null> {
  if (connection.registeredItems?.includes(item.itemCd)) return null;

  const response = await vsdcPost('/items/saveItem', buildSaveItemRequest(connection.tpin, connection.branchId, item));
  if (response.resultCd !== VSDC_SUCCESS && response.resultCd !== VSDC_DUPLICATE_DATA) {
    return friendlyError(response.resultCd, response.resultMsg);
  }

  await db
    .collection(CONNECTIONS)
    .doc(uid)
    .set({ registeredItems: [...(connection.registeredItems ?? []), item.itemCd] }, { merge: true });
  return null;
}

/** Reads the invoice and its tax treatment from the server's own records. */
async function loadSale(db: Firestore, uid: string, invoiceId: string, connection: Connection) {
  const user = db.collection('users').doc(uid);
  const invoiceSnapshot = await user.collection('invoices').doc(invoiceId).get();
  const invoice = invoiceSnapshot.data() as Invoice | undefined;
  if (!invoice) return null;

  const [tenantSnapshot, propertySnapshot, profile] = await Promise.all([
    invoice.tenantId ? user.collection('tenants').doc(invoice.tenantId).get() : null,
    invoice.propertyId ? user.collection('properties').doc(invoice.propertyId).get() : null,
    user.get(),
  ]);

  const tenant = tenantSnapshot?.data() as Tenant | undefined;
  const property = propertySnapshot?.data() as Property | undefined;
  const item = rentItemFor(profile.data()?.vat_registered === true, isCommercial(property?.type));
  const lines = (invoice.items ?? []).filter((line) => Number(line.amount) > 0);

  const sale: SaleRequest = {
    tpin: connection.tpin,
    branchId: connection.branchId,
    cisInvoiceNumber: `AST-${invoiceId}`.slice(0, 50),
    customerName: invoice.tenantName || tenant?.name || 'Tenant',
    customerPhone: tenant?.phone,
    issuedAt: new Date(),
    lines: lines.map((line) => ({ description: line.description, amount: Number(line.amount) })),
    item,
    remark: invoice.propertyName,
  };

  return lines.length > 0 ? sale : null;
}

/** Issues an invoice once, however often it is retried. */
export async function issueSmartInvoice(idToken: string, invoiceId: string): Promise<ZraActionResult> {
  const uid = await getSubscribedUid(idToken);
  if (!uid) return { success: false, message: NOT_ALLOWED };
  if (!isValidDocumentId(invoiceId)) return { success: false, message: 'Invoice not found.' };

  const db = getAdminDb();
  const connection = await loadConnection(db, uid);
  if (!connection) return { success: false, message: NOT_CONNECTED };

  const sale = await loadSale(db, uid, invoiceId, connection);
  if (!sale) return { success: false, message: 'This invoice has no amounts to issue.' };

  const itemError = await ensureItemRegistered(db, uid, connection, sale.item);
  if (itemError) return { success: false, message: itemError };

  const ref = smartInvoiceRef(db, uid, invoiceId);

  const claim = await db.runTransaction(async (tx) => {
    const existing = (await tx.get(ref)).data();
    const stalled = Date.now() - new Date(existing?.updatedAt ?? 0).getTime() > PENDING_RETRY_MS;

    if (existing?.status === 'issued' || existing?.status === 'credited') return 'done';
    if (existing?.status === 'pending' && !stalled) return 'busy';

    tx.set(ref, {
      uid,
      invoiceId,
      status: 'pending',
      cisInvcNo: sale.cisInvoiceNumber,
      updatedAt: new Date().toISOString(),
    });
    return 'claimed';
  });

  if (claim === 'done') return { success: true, message: 'This invoice has already been issued.' };
  if (claim === 'busy') return { success: false, message: 'This invoice is already being issued.' };

  const request = buildSaleRequest(sale);
  let response = await vsdcPost<ReceiptData>('/trnsSales/saveSales', request);

  // A retry after a lost response finds ZRA already holds the invoice.
  if (response.resultCd === VSDC_INVOICE_ALREADY_EXISTS) {
    response = await vsdcPost<ReceiptData>('/trnsSales/selectInvoice', {
      tpin: connection.tpin,
      bhfId: connection.branchId,
      invcSdcId: connection.sdcId,
      cisInvcNo: sale.cisInvoiceNumber,
    });
  }

  if (response.resultCd !== VSDC_SUCCESS || !response.data) {
    const message = friendlyError(response.resultCd, response.resultMsg);
    await ref.set({ status: 'failed', error: message, updatedAt: new Date().toISOString() }, { merge: true });
    return { success: false, message };
  }

  await ref.set(
    {
      status: 'issued',
      receipt: response.data,
      taxableAmount: request.totTaxblAmt,
      taxAmount: request.totTaxAmt,
      totalAmount: request.totAmt,
      taxCategory: sale.item.category,
      error: null,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  return { success: true, message: `Smart Invoice ${response.data.rcptNo} issued.` };
}

/** Fiscal invoices cannot be deleted, so a mistake is reversed by a credit note. */
export async function creditSmartInvoice(idToken: string, invoiceId: string, reason: string): Promise<ZraActionResult> {
  const uid = await getSubscribedUid(idToken);
  if (!uid) return { success: false, message: NOT_ALLOWED };
  if (!isValidDocumentId(invoiceId)) return { success: false, message: 'Invoice not found.' };

  const cleanReason = String(reason ?? '').trim().slice(0, 200);
  if (!cleanReason) return { success: false, message: 'Enter a reason for the credit note.' };

  const db = getAdminDb();
  const connection = await loadConnection(db, uid);
  if (!connection) return { success: false, message: NOT_CONNECTED };

  const ref = smartInvoiceRef(db, uid, invoiceId);
  const record = (await ref.get()).data();
  if (record?.status !== 'issued' || !record.receipt) {
    return { success: false, message: 'Only an issued Smart Invoice can be credited.' };
  }

  const sale = await loadSale(db, uid, invoiceId, connection);
  if (!sale) return { success: false, message: 'This invoice has no amounts to credit.' };

  const creditNumber = `${record.cisInvcNo}-CR`.slice(0, 50);
  let response = await vsdcPost<ReceiptData>(
    '/trnsSales/saveSales',
    buildCreditNoteRequest({
      ...sale,
      cisInvoiceNumber: creditNumber,
      originalReceiptNumber: record.receipt.rcptNo,
      originalSdcId: record.receipt.sdcId,
      reasonCode: '07',
      reason: cleanReason,
    })
  );

  if (response.resultCd === VSDC_INVOICE_ALREADY_EXISTS) {
    response = await vsdcPost<ReceiptData>('/trnsSales/selectInvoice', {
      tpin: connection.tpin,
      bhfId: connection.branchId,
      invcSdcId: connection.sdcId,
      cisInvcNo: creditNumber,
    });
  }

  if (response.resultCd !== VSDC_SUCCESS || !response.data) {
    return { success: false, message: friendlyError(response.resultCd, response.resultMsg) };
  }

  await ref.set(
    { status: 'credited', creditReceipt: response.data, creditReason: cleanReason, updatedAt: new Date().toISOString() },
    { merge: true }
  );

  return { success: true, message: `Credit note ${response.data.rcptNo} issued.` };
}
