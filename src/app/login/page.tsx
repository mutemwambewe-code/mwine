'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2, KeyRound, Loader2, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { requestTenantOtp, verifyTenantOtp } from '@/app/actions/tenant-portal';
import { MwineWordmark } from '@/components/layout/mwine-wordmark';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const managerSchema = z.object({
  email: z.string().email('Invalid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

type ManagerFormData = z.infer<typeof managerSchema>;
type LoginMode = 'manager' | 'tenant';

export default function LoginPage() {
  const [mode, setMode] = useState<LoginMode>('manager');
  const [isLoading, setIsLoading] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [isResetDialogOpen, setResetDialogOpen] = useState(false);

  // Tenant SMS OTP state
  const [tenantPhone, setTenantPhone] = useState('');
  const [otpStep, setOtpStep] = useState<'phone' | 'code'>('phone');
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpNotice, setOtpNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const auth = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedMode = params.get('mode');
    const prefilledPhone = params.get('phone');
    if (requestedMode === 'tenant' || prefilledPhone) {
      setMode('tenant');
    }
    if (prefilledPhone) {
      setTenantPhone(prefilledPhone);
    }
  }, []);

  const form = useForm<ManagerFormData>({
    resolver: zodResolver(managerSchema),
    defaultValues: { email: '', password: '' },
  });

  async function onManagerSubmit(values: ManagerFormData) {
    setIsLoading(true);
    try {
      await signInWithEmailAndPassword(auth, values.email, values.password);
      router.push('/dashboard');
    } catch (error: any) {
      let errorMessage = 'An unexpected error occurred. Please try again.';
      if (error.code === 'auth/invalid-credential') {
        errorMessage = 'Invalid email or password. Please check your credentials and try again.';
      }
      toast({ variant: 'destructive', title: 'Sign in failed', description: errorMessage });
    } finally {
      setIsLoading(false);
    }
  }

  async function handlePasswordReset() {
    if (!resetEmail) {
      toast({
        variant: 'destructive',
        title: 'Email required',
        description: 'Please enter your email address to reset your password.',
      });
      return;
    }
    setIsResetting(true);
    try {
      await sendPasswordResetEmail(auth, resetEmail);
      toast({
        title: 'Password reset email sent',
        description: `If an account exists for ${resetEmail}, you will receive a reset link.`,
      });
      setResetDialogOpen(false);
    } catch {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'Could not send password reset email. Please try again.',
      });
    } finally {
      setIsResetting(false);
    }
  }

  async function onRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    if (otpBusy) return;
    setOtpBusy(true);
    setOtpNotice(null);
    try {
      const res = await requestTenantOtp(tenantPhone);
      setOtpNotice({ ok: res.ok, text: res.message });
      if (res.ok) setOtpStep('code');
    } catch {
      setOtpNotice({ ok: false, text: 'Could not send sign-in code. Check your connection and try again.' });
    } finally {
      setOtpBusy(false);
    }
  }

  async function onVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (otpBusy) return;
    setOtpBusy(true);
    setOtpNotice(null);
    try {
      const res = await verifyTenantOtp(tenantPhone, otpCode);
      if (!res.ok) {
        setOtpNotice({ ok: false, text: res.message });
        return;
      }
      router.push('/portal');
    } catch {
      setOtpNotice({ ok: false, text: 'Could not verify code. Please try again.' });
    } finally {
      setOtpBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F6FB] p-4">
      <div className="mb-6 flex w-full max-w-md flex-col items-center gap-2">
        <Link href="/" aria-label="Mwine home">
          <MwineWordmark className="h-9 w-auto" />
        </Link>
        <p className="text-sm font-medium text-muted-foreground">Ownership. Intelligence. Control.</p>
      </div>

      {/* Dual choice: I manage properties vs I'm a tenant */}
      <div
        role="tablist"
        aria-label="Choose how you use Mwine"
        className="mb-4 grid w-full max-w-md grid-cols-2 gap-2 rounded-xl border border-border bg-white p-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'manager'}
          onClick={() => setMode('manager')}
          className={cn(
            'flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-bold transition-colors',
            mode === 'manager' ? 'bg-brand-navy text-white' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Building2 className="h-4 w-4" aria-hidden />
          I manage properties
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'tenant'}
          onClick={() => setMode('tenant')}
          className={cn(
            'flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-bold transition-colors',
            mode === 'tenant' ? 'bg-brand-navy text-white' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Smartphone className="h-4 w-4" aria-hidden />
          I&apos;m a tenant
        </button>
      </div>

      {mode === 'manager' ? (
        <Card className="w-full max-w-md border-border">
          <CardHeader>
            <CardTitle className="text-2xl">Owner &amp; Manager Sign In</CardTitle>
            <CardDescription>Sign in with your email and password to open your dashboard.</CardDescription>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onManagerSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email</FormLabel>
                      <FormControl>
                        <Input type="email" placeholder="owner@example.com" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Password</FormLabel>
                      <FormControl>
                        <Input type="password" placeholder="••••••••" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <Button type="submit" className="w-full" disabled={isLoading}>
                  {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Sign In
                </Button>
              </form>
            </Form>
            <div className="mt-4 text-center text-sm">
              New to Mwine?{' '}
              <Link href="/signup" className="font-semibold text-brand-navy underline">
                Start free trial
              </Link>
            </div>
            <div className="mt-2 text-center text-sm">
              <AlertDialog open={isResetDialogOpen} onOpenChange={setResetDialogOpen}>
                <AlertDialogTrigger asChild>
                  <Button variant="link" className="px-0">
                    Forgot Password?
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Reset Password</AlertDialogTitle>
                    <AlertDialogDescription>
                      Enter your email address and we&apos;ll send you a link to reset your password.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <Input
                    type="email"
                    placeholder="Enter your email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                  />
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={handlePasswordReset} disabled={isResetting}>
                      {isResetting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Send Reset Link'}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="w-full max-w-md border-border">
          <CardHeader>
            <CardTitle className="text-2xl">Tenant Sign In</CardTitle>
            <CardDescription>
              Sign in with the mobile phone number your landlord has on file. We&apos;ll send a one-time SMS code — no
              password needed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {otpStep === 'phone' ? (
              <form onSubmit={onRequestOtp} className="space-y-4">
                <div>
                  <Label htmlFor="tenant-phone">Mobile phone number</Label>
                  <Input
                    id="tenant-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={tenantPhone}
                    onChange={(e) => setTenantPhone(e.target.value)}
                    placeholder="0977 123 456"
                    className="mt-1.5"
                    required
                  />
                </div>
                {otpNotice && (
                  <p className={cn('text-xs leading-relaxed', otpNotice.ok ? 'text-emerald-700' : 'text-destructive')}>
                    {otpNotice.text}
                  </p>
                )}
                <Button type="submit" className="w-full" disabled={otpBusy}>
                  {otpBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Send one-time SMS code
                </Button>
                <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
                  <p className="font-semibold text-foreground">First time signing in as a tenant?</p>
                  <p className="mt-0.5">
                    Use the mobile number your landlord or caretaker saved on your tenancy. If it is not linked yet,
                    ask them to add your number in Mwine — or scan your building&apos;s QR poster to apply or report an
                    issue.
                  </p>
                </div>
              </form>
            ) : (
              <form onSubmit={onVerifyOtp} className="space-y-4">
                <div>
                  <Label htmlFor="tenant-otp" className="flex items-center gap-1.5">
                    <KeyRound className="h-4 w-4 text-primary" /> 6-digit SMS code
                  </Label>
                  <Input
                    id="tenant-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="mt-1.5 text-center font-mono text-lg tracking-widest"
                    required
                  />
                </div>
                {otpNotice && (
                  <p className={cn('text-xs leading-relaxed', otpNotice.ok ? 'text-emerald-700' : 'text-destructive')}>
                    {otpNotice.text}
                  </p>
                )}
                <Button type="submit" className="w-full" disabled={otpBusy || otpCode.length !== 6}>
                  {otpBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Verify &amp; open portal
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep('phone');
                    setOtpCode('');
                    setOtpNotice(null);
                  }}
                  className="block w-full text-center text-xs font-medium text-muted-foreground hover:text-foreground underline"
                >
                  Use a different phone number or resend code
                </button>
              </form>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
