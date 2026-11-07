'use client';

import { Suspense } from 'react';
import { SmartInvoicePanel } from '@/components/tax/smart-invoice-panel';
import { TaxCentre } from '@/components/tax/tax-centre';

export default function TaxPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Rental Tax</h1>
        <p className="text-muted-foreground">
          Estimates from the rent you have logged. Check them against your records before you file.
        </p>
      </div>
      <Suspense fallback={<div>Loading tax details...</div>}>
        <TaxCentre />
        <SmartInvoicePanel />
      </Suspense>
    </div>
  );
}
