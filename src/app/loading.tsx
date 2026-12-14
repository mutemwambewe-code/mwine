export default function Loading() {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 py-2" aria-busy="true" aria-label="Loading page">
      <div className="space-y-2">
        <div className="h-7 w-48 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-72 animate-pulse rounded-md bg-muted/70" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="h-24 animate-pulse rounded-lg border border-border bg-card" />
        <div className="h-24 animate-pulse rounded-lg border border-border bg-card" />
        <div className="h-24 animate-pulse rounded-lg border border-border bg-card" />
        <div className="h-24 animate-pulse rounded-lg border border-border bg-card" />
      </div>
      <div className="h-80 animate-pulse rounded-lg border border-border bg-card" />
    </div>
  );
}
