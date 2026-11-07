'use client';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format, parse } from 'date-fns';
import { formatKwacha } from '@/lib/pricing';
import { ratesForYear, type MonthlyTax } from '@/lib/zra/rental-tax';

type Landlord = { name: string; tpin: string };

/** A monthly summary and rent schedule to work from when filing on TaxOnline. */
export function downloadReturnPack(month: MonthlyTax, landlord: Landlord) {
  const doc = new jsPDF();
  const periodDate = parse(month.period, 'yyyy-MM', new Date());
  const periodLabel = format(periodDate, 'MMMM yyyy');
  const rates = ratesForYear(periodDate.getFullYear());

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Rental Income Tax Return Pack', 14, 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(periodLabel, 14, 28);

  autoTable(doc, {
    startY: 36,
    theme: 'plain',
    styles: { fontSize: 10, cellPadding: 1.5 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 60 } },
    body: [
      ['Landlord', landlord.name || 'Not set'],
      ['TPIN', landlord.tpin || 'Not set'],
      ['Gross rent received', formatKwacha(month.grossRent)],
      ['Rental income tax', formatKwacha(month.tax)],
      ...(month.vat > 0 ? [['VAT on commercial rent', formatKwacha(month.vat)]] : []),
      ['File and pay by', format(month.dueDate, 'd MMMM yyyy')],
      ['Rates applied', `0% to K${rates.nilLimit.toLocaleString('en-US')}, ${rates.lowerRate}% to K${rates.upperLimit.toLocaleString('en-US')}, ${rates.upperRate}% above, per year on gross rent`],
    ],
  });

  autoTable(doc, {
    startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8,
    head: [['Date', 'Tenant', 'Property', 'Unit', 'Method', 'Reference', 'Amount']],
    body: month.receipts.map((receipt) => [
      format(new Date(receipt.date), 'd MMM yyyy'),
      receipt.tenantName,
      receipt.property,
      receipt.unit,
      receipt.method,
      receipt.reference,
      formatKwacha(receipt.amount),
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [0, 20, 74] },
  });

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(
    doc.splitTextToSize(
      'Prepared by Assetta from the rent recorded in your account. This is a working paper, not a ZRA filing. Check the figures, then file and pay on TaxOnline.',
      180
    ),
    14,
    finalY + 10
  );

  doc.save(`assetta-rental-tax-${month.period}.pdf`);
}
