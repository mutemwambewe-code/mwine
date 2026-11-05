import { Check, Send } from 'lucide-react';

const STATS = [
  { label: 'Rent collected', value: 'K48,500' },
  { label: 'Occupied units', value: '23 of 24' },
  { label: 'In arrears', value: '3 tenants', alert: true },
  { label: 'Leases ending', value: '2 in 30 days' },
];

const RENT_STATUS = [
  { label: 'Paid', count: 18, className: 'bg-emerald-500' },
  { label: 'Pending', count: 2, className: 'bg-amber-400' },
  { label: 'Overdue', count: 3, className: 'bg-red-500' },
];

const OVERDUE_TENANTS = [
  { name: 'Chanda M.', unit: 'Kabulonga, Unit 4', owed: 'K2,500' },
  { name: 'Natasha B.', unit: 'Woodlands, Unit 2', owed: 'K3,200' },
  { name: 'Mwansa K.', unit: 'Kabulonga, Unit 7', owed: 'K2,500' },
];

/** A compact picture of the dashboard, drawn in code so it stays sharp and light. */
export function HeroPreview() {
  return (
    <div className="relative">
      <figure
        aria-label="Example of the Assetta dashboard, showing rent collected and tenants in arrears"
        className="overflow-hidden rounded-2xl border border-border bg-white shadow-[0_24px_60px_-20px_rgba(0,20,74,0.28)]"
      >
        <div className="flex items-center justify-between border-b border-border bg-muted px-4 py-2.5">
          <p className="text-sm font-bold">Dashboard</p>
          <p className="text-xs text-muted-foreground">Example data</p>
        </div>

        <div className="space-y-4 p-4">
          <dl className="grid grid-cols-2 gap-2.5">
            {STATS.map((stat) => (
              <div key={stat.label} className="rounded-xl border border-border p-3">
                <dt className="text-xs text-muted-foreground">{stat.label}</dt>
                <dd className={`mt-0.5 text-lg font-bold tracking-tight ${stat.alert ? 'text-red-600' : ''}`}>
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>

          <div>
            <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
              {RENT_STATUS.map((status) => (
                <span key={status.label} className={status.className} style={{ flexGrow: status.count }} />
              ))}
            </div>
            <ul className="mt-2 flex gap-4 text-xs text-muted-foreground">
              {RENT_STATUS.map((status) => (
                <li key={status.label} className="flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${status.className}`} aria-hidden />
                  {status.count} {status.label}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-border">
            <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-2.5">
              <p className="text-sm font-bold">Overdue this month</p>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-orange px-2.5 py-1.5 text-xs font-bold text-brand-navy">
                <Send className="h-3 w-3" aria-hidden />
                Remind all 3
              </span>
            </div>
            <ul className="divide-y divide-border">
              {OVERDUE_TENANTS.map((tenant) => (
                <li key={tenant.name} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div>
                    <p className="text-sm font-semibold">{tenant.name}</p>
                    <p className="text-xs text-muted-foreground">{tenant.unit}</p>
                  </div>
                  <p className="text-sm font-bold text-red-600">{tenant.owed}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </figure>

      <div className="absolute -bottom-20 -left-8 hidden w-64 rounded-xl border border-border bg-white p-3 shadow-lg xl:block" aria-hidden>
        <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-700">
          <Check className="h-3.5 w-3.5" />
          SMS sent to 3 tenants
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Hi Chanda, your rent of K2,500 for Unit 4 is overdue. Please pay as soon as you can.
        </p>
      </div>
    </div>
  );
}
