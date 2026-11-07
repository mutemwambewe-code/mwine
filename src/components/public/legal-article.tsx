import type { ReactNode } from 'react';

/** The frame for the Terms and the Privacy Policy: one readable column, phone-first. */
export function LegalArticle({
  eyebrow,
  title,
  effective,
  children,
}: {
  eyebrow: string;
  title: string;
  effective: string;
  children: ReactNode;
}) {
  return (
    <article className="space-y-8 rounded-2xl border border-border bg-card p-6 leading-relaxed shadow-sm sm:p-8">
      <header className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-orange-700">{eyebrow}</p>
        <h1 className="text-2xl font-bold leading-tight text-brand-navy">{title}</h1>
        <p className="text-sm text-muted-foreground">Effective {effective}</p>
      </header>
      {children}
    </article>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold text-brand-navy">{title}</h2>
      {children}
    </section>
  );
}

export function LegalList({ items, ordered = false }: { items: ReactNode[]; ordered?: boolean }) {
  const List = ordered ? 'ol' : 'ul';
  return (
    <List className={`${ordered ? 'list-decimal' : 'list-disc'} space-y-2 pl-5 marker:text-muted-foreground`}>
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </List>
  );
}

/** A table that scrolls sideways on a phone instead of squeezing its columns. */
export function LegalTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full min-w-[520px] border-collapse text-left text-sm">
        <thead>
          <tr>
            {head.map((cell) => (
              <th key={cell} className="border-b border-border px-2 py-2 font-semibold text-brand-navy">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="align-top">
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="border-b border-border/60 px-2 py-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
