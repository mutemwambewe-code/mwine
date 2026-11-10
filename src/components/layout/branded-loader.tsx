'use client';

import { useEffect, useState } from 'react';

/**
 * The loading screen: the Assetta mark, a calm progress line, and a rotating
 * tip, so a slow connection still teaches something useful. Kept tiny (no
 * images beyond the icon, no libraries) because it shows before the app loads.
 */
export const LOADING_TIPS = [
  'Send rent reminders a few days before the due date, so tenants can plan for it.',
  'Name your units once, and every invoice, report and QR code uses the same names.',
  'Put a Report code up in each building. Repairs and complaints arrive straight in Requests.',
  'Record payments as they arrive, and Assetta can send each tenant a receipt for you.',
  'Add your mobile money and bank details once, and they appear on every invoice.',
  'An empty unit is the most expensive one you own. Your dashboard shows occupancy at a glance.',
  'The Tax page works out your rental income tax and when it is due.',
  'Applications from your Apply code arrive with the move-in date and household size filled in.',
  'Leases ending soon? Start the renewal conversation a month early.',
  'Lost your signal? Changes you make are saved on this device and sync when it returns.',
] as const;

const ROTATE_MS = 4500;

export function BrandedLoader({ message = 'Getting your portfolio ready' }: { message?: string }) {
  const [tip, setTip] = useState<number | null>(null);

  useEffect(() => {
    // Chosen after mounting, so the server and browser render the same first frame.
    setTip(Math.floor(Math.random() * LOADING_TIPS.length));
    const timer = window.setInterval(() => setTip((current) => ((current ?? 0) + 1) % LOADING_TIPS.length), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-background px-6" role="status" aria-live="polite">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon-192x192.png" width={56} height={56} alt="" className="rounded-2xl shadow-sm" />
      <p className="mt-6 text-base font-semibold text-foreground">{message}</p>
      <div className="mt-4 h-1 w-40 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full w-1/3 animate-[loader-slide_1.4s_ease-in-out_infinite] rounded-full bg-[#F97420]" />
      </div>
      <p className="mt-8 min-h-[3rem] max-w-sm text-center text-sm leading-relaxed text-muted-foreground transition-opacity duration-500" key={tip ?? -1}>
        {tip !== null && (
          <>
            <span className="font-semibold text-foreground">Tip: </span>
            {LOADING_TIPS[tip]}
          </>
        )}
      </p>
      <style>{`@keyframes loader-slide { 0% { transform: translateX(-100%); } 100% { transform: translateX(300%); } }`}</style>
    </div>
  );
}
