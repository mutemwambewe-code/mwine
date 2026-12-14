'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { Tenant, InvoiceItem } from '@/lib/types';
import { formatDocDate, formatMoney } from '@/lib/documents/format';
import { activeInvoiceBranding, type InvoiceBranding } from '@/lib/invoice-branding';
import {
  hasRentPaymentDetails,
  rentPaymentBlocks,
  type RentPaymentDetails,
} from '@/lib/rent-payment-details';

interface InvoicePreviewProps {
  tenant?: Tenant;
  items: Partial<InvoiceItem>[];
  totalAmount: number;
  dueDate?: Date;
  notes?: string;
  landlordName: string;
  payment: RentPaymentDetails;
  branding?: InvoiceBranding | null;
}

/** Mirrors the invoice email & PDF, including optional custom branding, so landlords see what tenants get. */
export function InvoicePreview({
  tenant,
  items,
  totalAmount,
  dueDate,
  notes,
  landlordName,
  payment,
  branding,
}: InvoicePreviewProps) {
  const brand = activeInvoiceBranding(branding);
  const accent = brand?.accentColor || '#00144A';
  const barColor = brand?.accentColor || '#F97420';
  const senderDisplay = brand?.businessName || landlordName;
  const tenantName = tenant?.name || 'Tenant name';
  const propertyName = tenant?.property || 'Property name';
  const issued = formatDocDate(new Date().toISOString());
  const due = dueDate ? formatDocDate(dueDate.toISOString()) : 'on receipt';
  const blocks = rentPaymentBlocks(payment);
  const businessLines = brand
    ? [brand.businessAddress, brand.businessPhone, brand.businessEmail].filter(Boolean)
    : [];

  return (
    <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-700">
      <div className="p-6 sm:p-8">
        <div className={`flex items-center ${brand?.logoPosition === 'right' ? 'justify-end' : 'justify-start'}`}>
          {brand?.logoDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={brand.logoDataUrl}
              alt={senderDisplay}
              className="max-h-12 w-auto max-w-[160px] object-contain"
            />
          ) : (
            <Image src="/email/mwine-wordmark.png" alt="Mwine" width={132} height={33} className="h-auto w-[132px]" />
          )}
        </div>
        <div className="mt-5 h-[3px] w-10 rounded" style={{ backgroundColor: barColor }} />
        <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
          Invoice number assigned on sending
        </p>
        <h3 className="mt-1 text-2xl font-bold tracking-tight" style={{ color: accent }}>
          Your invoice from {senderDisplay}
        </h3>
        <p className="text-slate-500">{propertyName}</p>
        {businessLines.length > 0 && (
          <p className="mt-1 text-xs text-slate-500">{businessLines.join(' · ')}</p>
        )}

        <p className="mt-6">Hello {tenantName},</p>
        <p className="mt-3">
          {senderDisplay} has sent you an invoice for {propertyName}.
        </p>

        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Amount due</p>
          <p className="mt-0.5 text-3xl font-bold tracking-tight" style={{ color: accent }}>
            {formatMoney(totalAmount)}
          </p>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Due</p>
              <p className="font-semibold text-slate-900">{due}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Issued</p>
              <p className="font-semibold text-slate-900">{issued}</p>
            </div>
          </div>
        </div>

        <table className="mt-6 w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-[11px] uppercase tracking-[0.08em] text-slate-500">
              <th className="pb-2 text-left font-semibold">Description</th>
              <th className="pb-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr key={index} className="border-b border-slate-100">
                <td className="py-3 pr-4">{item.description || '...'}</td>
                <td className="whitespace-nowrap py-3 text-right text-slate-900">{formatMoney(item.amount ?? 0)}</td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr className="border-b border-slate-100">
                <td className="py-3 italic text-slate-400" colSpan={2}>
                  No items added yet
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <td className="pt-4 font-bold text-slate-900">Total due</td>
              <td className="whitespace-nowrap pt-4 text-right text-base font-bold" style={{ color: accent }}>
                {formatMoney(totalAmount)}
              </td>
            </tr>
          </tfoot>
        </table>

        <h4 className="mt-8 font-semibold" style={{ color: accent }}>
          How to pay
        </h4>
        {hasRentPaymentDetails(payment) ? (
          <div className="mt-2 space-y-3 text-sm">
            <p>
              Use the <span className="font-semibold text-slate-900">invoice number</span> as the payment reference.
            </p>
            {blocks.map((block) => (
              <div key={block.title}>
                <p className="font-bold" style={{ color: accent }}>
                  {block.title}
                </p>
                {block.rows.map((row) => (
                  <p key={row.label}>
                    <span className="inline-block min-w-[130px] text-slate-500">{row.label}</span>
                    <span className="font-semibold text-slate-900">{row.value}</span>
                  </p>
                ))}
              </div>
            ))}
            {payment.instructions && <p className="whitespace-pre-wrap">{payment.instructions}</p>}
            <p className="text-xs text-slate-500">
              These payment details come from {senderDisplay}. Pay only into accounts you recognise. Mwine does not
              collect or hold rent.
            </p>
          </div>
        ) : (
          <div className="mt-2 rounded-xl border border-dashed border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
            Tenants will be asked to contact you for payment details.{' '}
            <Link href="/settings?tab=payments" className="font-semibold underline underline-offset-2">
              Add your mobile money or bank details
            </Link>{' '}
            to show them on every invoice.
          </div>
        )}

        {notes && (
          <>
            <h4 className="mt-6 font-semibold" style={{ color: accent }}>
              Notes
            </h4>
            <p className="mt-2 whitespace-pre-wrap text-sm">{notes}</p>
          </>
        )}

        {brand?.footerText && <p className="mt-6 border-t border-slate-100 pt-3 text-xs text-slate-500">{brand.footerText}</p>}

        <div
          className="mt-8 inline-flex items-center rounded-[10px] px-5 py-3 text-sm font-semibold text-white"
          style={{ backgroundColor: accent }}
        >
          Download PDF copy
        </div>
      </div>
    </div>
  );
}
