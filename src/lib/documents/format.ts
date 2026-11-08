// Formatting shared by invoice emails, PDFs and the in-app preview. Kept apart
// from the PDF module so pages can use it without loading jsPDF.

export function formatMoney(amount: unknown): string {
  const value = Number(amount);
  const safe = Number.isFinite(value) ? value : 0;
  return `ZMW ${safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDocDate(value: unknown): string {
  const date = new Date(String(value ?? ''));
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lusaka' });
}
