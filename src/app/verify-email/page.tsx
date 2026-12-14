'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, MailCheck } from 'lucide-react';
import { useUser } from '@/firebase';
import { MwineWordmark } from '@/components/layout/mwine-wordmark';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { authHeaders } from '@/lib/auth-headers';
import { TRIAL_DAYS } from '@/lib/pricing';
import { sendVerificationEmail } from '@/lib/verification-email';

const POLL_INTERVAL_MS = 4000;
/** Stop checking after this long; the button still works. */
const POLL_LIMIT_MS = 20 * 60 * 1000;

export default function VerifyEmailPage() {
  const { user, isUserLoading } = useUser();
  const router = useRouter();
  const { toast } = useToast();
  const [isChecking, setIsChecking] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [verified, setVerified] = useState(false);
  const inFlight = useRef(false);
  /** Set once the email is verified, so no later check starts the trial again. */
  const finished = useRef(false);

  useEffect(() => {
    if (!isUserLoading && !user) router.replace('/login');
  }, [isUserLoading, user, router]);

  // People arrive here from the link in the email, already verified.
  useEffect(() => {
    if (user && !isUserLoading) startTrial({ quiet: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, isUserLoading]);

  // Most people open the link in another tab or on their phone. Check quietly
  // every few seconds, and whenever this tab comes back into view, so the page
  // moves on by itself once the email is verified.
  useEffect(() => {
    if (!user || isUserLoading) return;
    const startedAt = Date.now();
    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - startedAt > POLL_LIMIT_MS) return;
      void startTrial({ quiet: true });
    };
    const timer = window.setInterval(check, POLL_INTERVAL_MS);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, isUserLoading]);

  async function startTrial({ quiet = false } = {}) {
    if (!user || inFlight.current || finished.current) return;
    inFlight.current = true;

    if (!quiet) setIsChecking(true);
    try {
      await user.reload();

      if (!user.emailVerified) {
        if (quiet) return;
        toast({
          variant: 'destructive',
          title: 'Your email is not verified yet',
          description: 'Open the link we sent you, then try again.',
        });
        return;
      }

      finished.current = true;
      setVerified(true);
      const response = await fetch('/api/subscription/trial', { method: 'POST', headers: await authHeaders(user) });
      // A brand-new trial opens the 3-step /welcome setup wizard; 409 means the
      // account already had its trial or has paid, so go straight to /dashboard.
      if (response.ok) {
        router.replace('/welcome');
      } else if (response.status === 409) {
        router.replace('/dashboard');
      } else {
        router.replace('/billing');
      }
    } catch (error) {
      console.error('[VerifyEmail] Could not start trial:', error);
      // Let the next check, or the button, try again.
      finished.current = false;
      setVerified(false);
      if (!quiet) toast({ variant: 'destructive', title: 'Something went wrong', description: 'Please try again.' });
    } finally {
      inFlight.current = false;
      setIsChecking(false);
    }
  }

  async function resend() {
    if (!user) return;

    setIsResending(true);
    try {
      await sendVerificationEmail(user);
      toast({ title: 'Verification email sent', description: `We sent a new link to ${user.email}.` });
    } catch (error) {
      console.error('[VerifyEmail] Could not resend:', error);
      toast({ variant: 'destructive', title: 'Please wait a few minutes before trying again' });
    } finally {
      setIsResending(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <div className="mb-6 flex w-full max-w-sm flex-col items-center gap-2 text-center">
        <Link href="/" aria-label="Mwine home">
          <MwineWordmark className="h-9 w-auto" />
        </Link>
        <p className="text-center text-sm font-medium text-muted-foreground">Ownership. Intelligence. Control.</p>
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <MailCheck className="mb-2 h-8 w-8 text-primary" aria-hidden />
          <CardTitle className="text-2xl">{verified ? 'Email verified' : 'Verify your email'}</CardTitle>
          <CardDescription aria-live="polite">
            {verified
              ? 'Setting up your account and opening your dashboard…'
              : `We sent a link to ${user?.email ?? 'your inbox'}. Open it on any device. This page moves on by itself once you have, and your ${TRIAL_DAYS}-day free trial begins.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button className="w-full" disabled={isChecking} onClick={() => startTrial()}>
            {isChecking && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            I have verified my email
          </Button>
          <Button variant="outline" className="w-full" disabled={isResending} onClick={resend}>
            Send the link again
          </Button>
          <p className="pt-1 text-center text-sm text-muted-foreground">
            Prefer to skip the trial?{' '}
            <Link href="/billing" className="underline">
              Choose a plan
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
