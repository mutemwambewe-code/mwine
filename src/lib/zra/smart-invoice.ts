/**
 * Builds requests for ZRA's VSDC API, following the specification published on
 * 2 October 2026. These are plain functions so that they can be tested without a
 * VSDC. Amounts have up to four decimal places, and unit prices include tax.
 */

export const VSDC_SUCCESS = '000';
export const VSDC_DEVICE_ALREADY_INSTALLED = '902';
export const VSDC_INVOICE_ALREADY_EXISTS = '924';
export const VSDC_DUPLICATE_DATA = '994';

/** UNSPSC level 4 codes, which ZRA requires for every registered item. */
const RESIDENTIAL_RENT_CLASS = '80131501';
const COMMERCIAL_RENT_CLASS = '80131502';

const VAT_RATE = 16;

export type TaxCategory = 'A' | 'D' | 'TOT';

export type RentItem = {
    itemCd: string;
    itemClsCd: string;
    itemNm: string;
    category: TaxCategory;
};

export type SmartInvoiceLine = { description: string; amount: number };

export type SaleRequest = {
    tpin: string;
    branchId: string;
    cisInvoiceNumber: string;
    customerName: string;
    customerPhone?: string;
    issuedAt: Date;
    lines: SmartInvoiceLine[];
    item: RentItem;
    remark?: string;
};

export type CreditRequest = SaleRequest & {
    originalReceiptNumber: number;
    originalSdcId: string;
    /** See section 6.15 of the specification. "07" is "Other". */
    reasonCode: string;
    reason: string;
};

function round4(value: number): number {
    return Math.round(value * 10_000) / 10_000;
}

/**
 * VAT-registered landlords charge VAT on commercial lets and exempt domestic
 * ones. Everyone else uses TOT, which ZRA defines for turnover from taxpayers not
 * registered for VAT, and which shows no tax on the invoice.
 */
export function taxCategoryFor(vatRegistered: boolean, commercial: boolean): TaxCategory {
    if (!vatRegistered) return 'TOT';
    return commercial ? 'A' : 'D';
}

/** Item codes follow section 6.16: country, product type, packaging, unit, number. */
export function rentItemFor(vatRegistered: boolean, commercial: boolean): RentItem {
    const category = taxCategoryFor(vatRegistered, commercial);
    const number = { TOT: commercial ? 2 : 1, D: 3, A: 4 }[category];

    return {
        itemCd: `ZM3NTU${String(number).padStart(7, '0')}`,
        itemClsCd: commercial ? COMMERCIAL_RENT_CLASS : RESIDENTIAL_RENT_CLASS,
        itemNm: commercial ? 'Commercial property rent' : 'Residential property rent',
        category,
    };
}

export function buildSaveItemRequest(tpin: string, branchId: string, item: RentItem) {
    return {
        tpin,
        bhfId: branchId,
        itemCd: item.itemCd,
        itemClsCd: item.itemClsCd,
        itemTyCd: '3',
        itemNm: item.itemNm,
        itemStdNm: item.itemNm,
        orgnNatCd: 'ZM',
        pkgUnitCd: 'NT',
        qtyUnitCd: 'U',
        vatCatCd: item.category,
        iplCatCd: null,
        tlCatCd: null,
        exciseTxCatCd: null,
        btchNo: null,
        bcd: null,
        dftPrc: 1,
        manufacturerTpin: null,
        manufacturerItemCd: null,
        rrp: null,
        svcChargeYn: 'N',
        rentalYn: 'Y',
        addInfo: null,
        sftyQty: 0,
        isrcAplcbYn: 'N',
        useYn: 'Y',
        regrNm: 'Assetta',
        regrId: 'assetta',
        modrNm: 'Assetta',
        modrId: 'assetta',
    };
}

function lusakaParts(date: Date) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Lusaka',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(date);
    const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
    const day = `${value('year')}${value('month')}${value('day')}`;
    return { day, stamp: `${day}${value('hour')}${value('minute')}${value('second')}` };
}

/** Converts a Zambian number to the 10-digit form the API allows, or drops it. */
function localPhone(phone: string | undefined): string | undefined {
    const digits = (phone ?? '').replace(/\D/g, '').replace(/^260/, '');
    const local = digits.length === 9 ? `0${digits}` : digits;
    return /^0\d{9}$/.test(local) ? local : undefined;
}

function lineAmounts(line: SmartInvoiceLine, category: TaxCategory) {
    const taxExclusive = round4(line.amount);
    const tax = category === 'A' ? round4((taxExclusive * VAT_RATE) / 100) : 0;
    return { taxExclusive, tax, total: round4(taxExclusive + tax) };
}

/** A fresh sale. Rent on the app's invoices is before VAT, as in ZRA's own example. */
export function buildSaleRequest(sale: SaleRequest) {
    const { tpin, branchId, cisInvoiceNumber, customerName, issuedAt, lines, item, remark } = sale;
    const { day, stamp } = lusakaParts(issuedAt);
    const amounts = lines.map((line) => lineAmounts(line, item.category));
    const taxable = round4(amounts.reduce((total, amount) => total + amount.taxExclusive, 0));
    const tax = round4(amounts.reduce((total, amount) => total + amount.tax, 0));

    return {
        tpin,
        bhfId: branchId,
        orgInvcNo: 0,
        cisInvcNo: cisInvoiceNumber,
        custTpin: null,
        custMblNo: localPhone(sale.customerPhone) ?? null,
        custNm: customerName.slice(0, 60),
        salesTyCd: 'N',
        rcptTyCd: 'S',
        pmtTyCd: '02',
        salesSttsCd: '02',
        cfmDt: stamp,
        salesDt: day,
        stockRlsDt: null,
        cnclReqDt: null,
        cnclDt: null,
        rfdDt: null,
        rfdRsnCd: null,
        totItemCnt: lines.length,
        taxblAmtA: item.category === 'A' ? taxable : 0,
        taxblAmtB: 0,
        taxblAmtC1: 0,
        taxblAmtC2: 0,
        taxblAmtC3: 0,
        taxblAmtD: item.category === 'D' ? taxable : 0,
        taxblAmtRvat: 0,
        taxblAmtE: 0,
        taxblAmtF: 0,
        taxblAmtIpl1: 0,
        taxblAmtIpl2: 0,
        taxblAmtTl: 0,
        taxblAmtEcm: 0,
        taxblAmtExeeg: 0,
        taxblAmtTot: item.category === 'TOT' ? taxable : 0,
        taxRtA: 16,
        taxRtB: 16,
        taxRtC1: 0,
        taxRtC2: 0,
        taxRtC3: 0,
        taxRtD: 0,
        taxRtRvat: 16,
        taxRtE: 0,
        taxRtF: 10,
        taxRtIpl1: 5,
        taxRtIpl2: 0,
        taxRtTl: 1.5,
        taxRtEcm: 5,
        taxRtExeeg: 3,
        taxRtTot: 0,
        taxAmtA: tax,
        taxAmtB: 0,
        taxAmtC1: 0,
        taxAmtC2: 0,
        taxAmtC3: 0,
        taxAmtD: 0,
        taxAmtRvat: 0,
        taxAmtE: 0,
        taxAmtF: 0,
        taxAmtIpl1: 0,
        taxAmtIpl2: 0,
        taxAmtTl: 0,
        taxAmtEcm: 0,
        taxAmtExeeg: 0,
        taxAmtTot: 0,
        totTaxblAmt: taxable,
        totTaxAmt: tax,
        totAmt: round4(taxable + tax),
        prchrAcptcYn: 'N',
        remark: remark ?? '',
        regrId: 'assetta',
        regrNm: 'Assetta',
        modrId: 'assetta',
        modrNm: 'Assetta',
        saleCtyCd: '1',
        lpoNumber: null,
        currencyTyCd: 'ZMW',
        exchangeRt: 1,
        destnCountryCd: null,
        dbtRsnCd: null,
        invcAdjustReason: '',
        itemList: lines.map((line, index) => ({
            itemSeq: index + 1,
            itemCd: item.itemCd,
            itemClsCd: item.itemClsCd,
            itemNm: line.description.slice(0, 200),
            bcd: null,
            pkgUnitCd: 'NT',
            pkg: 1,
            qtyUnitCd: 'U',
            qty: 1,
            prc: amounts[index].total,
            splyAmt: amounts[index].total,
            dcRt: 0,
            dcAmt: 0,
            isrccCd: '',
            isrccNm: '',
            isrcRt: 0,
            isrcAmt: 0,
            vatCatCd: item.category,
            iplCatCd: null,
            tlCatCd: null,
            exciseTxCatCd: null,
            vatTaxblAmt: amounts[index].taxExclusive,
            vatAmt: amounts[index].tax,
            exciseTaxblAmt: 0,
            tlTaxblAmt: 0,
            iplTaxblAmt: 0,
            iplAmt: 0,
            tlAmt: 0,
            exciseTxAmt: 0,
            totAmt: amounts[index].total,
        })),
    };
}

/** A full credit note against an issued invoice. Amounts stay positive. */
export function buildCreditNoteRequest(credit: CreditRequest) {
    return {
        ...buildSaleRequest(credit),
        rcptTyCd: 'R',
        orgInvcNo: credit.originalReceiptNumber,
        orgSdcId: credit.originalSdcId,
        rfdRsnCd: credit.reasonCode,
        remark: credit.reason,
        invcAdjustReason: credit.reason,
    };
}
