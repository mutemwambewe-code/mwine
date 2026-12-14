/**
 * Pages anyone can open without an account: the pages behind QR codes, report
 * tracking, and the Privacy Policy and Terms. ClientProviders renders these
 * without the landlord app (no sign-in or billing redirects, no sidebar, no
 * prompts and no Firebase in the browser), so a signed-in manager sees what a
 * tenant sees.
 */
export function isPublicPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return (
    pathname === '/privacy' ||
    pathname === '/terms' ||
    pathname === '/refunds' ||
    pathname === '/portal' ||
    /^\/(q|track)(\/|$)/.test(pathname)
  );
}
