// Browser-side loader for the Lenco Pay widget. Server-only Lenco helpers live in
// lenco.ts, which uses Node's crypto and must not be imported here.
// Script URLs: https://lenco-api.readme.io/v2.0/reference/accept-payments

const PRODUCTION_SCRIPT = 'https://pay.lenco.co/js/v1/inline.js';
const SANDBOX_SCRIPT = 'https://pay.sandbox.lenco.co/js/v1/inline.js';
const LOAD_TIMEOUT_MS = 15000;

export function getLencoScriptUrl(): string {
  return process.env.NEXT_PUBLIC_LENCO_IS_SANDBOX === 'true' ? SANDBOX_SCRIPT : PRODUCTION_SCRIPT;
}

let pending: Promise<void> | null = null;

/**
 * Resolves once window.LencoPay exists. Adds the script if the page does not
 * already have it, and waits for a slow connection rather than failing at once.
 */
export function loadLencoSdk(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('The payment window can only open in a browser.'));
  }
  if ((window as any).LencoPay) return Promise.resolve();
  if (pending) return pending;

  pending = new Promise<void>((resolve, reject) => {
    const src = getLencoScriptUrl();
    let script = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (!script) {
      script = document.createElement('script');
      script.src = src;
      script.async = true;
      document.head.appendChild(script);
    }

    const started = Date.now();
    const timer = window.setInterval(() => {
      if ((window as any).LencoPay) {
        window.clearInterval(timer);
        resolve();
      } else if (Date.now() - started > LOAD_TIMEOUT_MS) {
        window.clearInterval(timer);
        // Remove the failed tag so the next attempt fetches the script again.
        script?.remove();
        reject(
          new Error(
            'The secure payment window could not load. Check your connection, turn off any ad or script blocker for this site, and try again.'
          )
        );
      }
    }, 200);
  }).finally(() => {
    pending = null;
  });

  return pending;
}
