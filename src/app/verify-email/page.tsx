'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, MailCheck } from 'lucide-react';
import { useUser } from '@/firebase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { authHeaders } from '@/lib/auth-headers';
import { TRIAL_DAYS } from '@/lib/pricing';
import { sendVerificationEmail } from '@/lib/verification-email';

export default function VerifyEmailPage() {
  const { user, isUserLoading } = useUser();
  const router = useRouter();
  const { toast } = useToast();
  const [isChecking, setIsChecking] = useState(false);
  const [isResending, setIsResending] = useState(false);

  useEffect(() => {
    if (!isUserLoading && !user) router.replace('/login');
  }, [isUserLoading, user, router]);

  // People arrive here from the link in the email, already verified.
  useEffect(() => {
    if (user && !isUserLoading) startTrial({ quiet: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, isUserLoading]);

  async function startTrial({ quiet = false } = {}) {
    if (!user) return;

    setIsChecking(true);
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

      const response = await fetch('/api/subscription/trial', { method: 'POST', headers: await authHeaders(user) });
      // 409 means the account already had its trial or has paid. The app layout
      // sends anyone without access on to /billing.
      router.push(response.ok || response.status === 409 ? '/dashboard' : '/billing');
    } catch (error) {
      console.error('[VerifyEmail] Could not start trial:', error);
      toast({ variant: 'destructive', title: 'Something went wrong', description: 'Please try again.' });
    } finally {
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
      <div className="mb-8 flex w-full max-w-sm flex-col items-center gap-2">
        <Image src="/login-heading.png" width={240} height={60} alt="Assetta" />
        <p className="text-center text-muted-foreground">Your assets - optimized.</p>
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <MailCheck className="mb-2 h-8 w-8 text-primary" aria-hidden />
          <CardTitle className="text-2xl">Verify your email</CardTitle>
          <CardDescription>
            We sent a link to {user?.email ?? 'your inbox'}. Open it, then come back to start your {TRIAL_DAYS}-day free trial.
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
