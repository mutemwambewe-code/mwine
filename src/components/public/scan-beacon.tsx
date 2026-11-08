'use client';

import { useEffect } from 'react';

/**
 * Counts this visit to a QR code page, once per browser tab. It runs only in a
 * real browser, so link previews and crawlers are not counted, and it never
 * delays the page. The token is read from the address bar, so it is not passed
 * through props.
 */
export function ScanBeacon() {
  useEffect(() => {
    const token = window.location.pathname.split('/')[2] ?? '';
    if (!token) return;

    const key = `assetta-scan-${token}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, '1');
    } catch {
      // Storage can be blocked; count the visit anyway.
    }

    const body = new Blob([token], { type: 'text/plain' });
    if (!navigator.sendBeacon?.('/api/qr/scan', body)) {
      fetch('/api/qr/scan', { method: 'POST', body: token, keepalive: true }).catch(() => {});
    }
  }, []);

  return null;
}
