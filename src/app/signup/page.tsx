'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Building2, CheckCircle2, Loader2, QrCode, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { acceptLegalTerms } from '@/app/actions/legal';
import { MwineWordmark } from '@/components/layout/mwine-wordmark';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth, useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { buildTenantPortalSignInUrl } from '@/lib/onboarding';
import { TRIAL_DAYS } from '@/lib/pricing';
import type { UserProfile } from '@/lib/types';
import { cn } from '@/lib/utils';
import { sendVerificationEmail } from '@/lib/verification-email';

const formSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters.'),
  email: z.string().email('Invalid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
  // Written consent, given by a clear action (Data Protection Act, s15).
  accept: z.boolean().refine((value) => value, 'Please accept the Terms of Service and Privacy Policy to continue.'),
});

type FormData = z.infer<typeof formSchema>;
type SignupRole = 'owner' | 'tenant';

export default function SignupPage() {
  const [role, setRole] = useState<SignupRole>('owner');
  const [tenantPhone, setTenantPhone] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const auth = useAuth();
  const firestore = useFirestore();
  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    const requestedRole = new URLSearchParams(window.location.search).get('role');
    if (requestedRole === 'tenant') setRole('tenant');
  }, []);

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      accept: false,
    },
  });

  async function onSubmit(values: FormData) {
    setIsLoading(true);
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, values.email, values.password);
      const user = userCredential.user;

      await updateProfile(user, {
        displayName: values.name,
      });

      // The profile starts inactive. Only the server can start the free trial.
      const userProfileRef = doc(firestore, 'users', user.uid);
      const newUserProfile: UserProfile = {
        uid: user.uid,
        email: user.email,
        name: values.name,
        phone: user.phoneNumber,
        role: 'USER',
        trial_start_date: new Date().toISOString(),
        trial_end_date: new Date().toISOString(),
        subscription_status: 'INACTIVE',
        plan: null,
        current_period_end: null,
      };
      await setDoc(userProfileRef, newUserProfile);

      // The server records the consent given above, after the profile exists.
      // If this fails, the app asks again on the next visit, so it never blocks sign-up.
      await acceptLegalTerms(await user.getIdToken(), 'signup').catch((error) =>
        console.error('Could not record consent at sign-up:', error)
      );

      // The free trial is limited to verified email addresses.
      await sendVerificationEmail(user).catch((error) => {
        console.error('Verification email failed:', error);
        toast({
          variant: 'destructive',
          title: 'We could not send your verification email',
          description: 'Your account is ready. Use Resend on the next screen to try again.',
        });
      });

      router.push('/verify-email');
    } catch (error: any) {
      console.error('Signup error:', error);
      let errorMessage = 'An unexpected error occurred. Please try again.';
      if (error.code === 'auth/email-already-in-use') {
        errorMessage = 'This email is already in use. Please log in or use a different email.';
      }
      toast({
        variant: 'destructive',
        title: 'Sign-up Failed',
        description: errorMessage,
      });
    } finally {
      setIsLoading(false);
    }
  }

  function onTenantContinue(e: React.FormEvent) {
    e.preventDefault();
    const target = buildTenantPortalSignInUrl(window.location.origin, tenantPhone);
    const url = new URL(target);
    router.push(`${url.pathname}${url.search}`);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <div className="mb-6 flex w-full max-w-md flex-col items-center gap-2 text-center">
        <Link href="/" aria-label="Mwine home">
          <MwineWordmark className="h-9 w-auto" />
        </Link>
        <p className="text-sm font-medium text-muted-foreground">Ownership. Intelligence. Control.</p>
      </div>

      {/* Role fork: Property Owner vs Tenant */}
      <div
        role="tablist"
        aria-label="Choose how you use Mwine"
        className="mb-4 grid w-full max-w-md grid-cols-2 gap-1.5 rounded-lg border border-border bg-card p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={role === 'owner'}
          onClick={() => setRole('owner')}
          className={cn(
            'flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-bold transition-colors sm:text-sm',
            role === 'owner'
              ? 'bg-brand-navy text-white'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <Building2 className="h-4 w-4" />
          Property Owner
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={role === 'tenant'}
          onClick={() => setRole('tenant')}
          className={cn(
            'flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-bold transition-colors sm:text-sm',
            role === 'tenant'
              ? 'bg-brand-navy text-white'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <Smartphone className="h-4 w-4" />
          I&apos;m a Tenant
        </button>
      </div>

      {role === 'owner' ? (
        <Card className="w-full max-w-md border-border shadow-none">
          <CardHeader>
            <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#B8480A]">
              <span>1. Account</span>
              <span aria-hidden>→</span>
              <span>2. Verify email</span>
              <span aria-hidden>→</span>
              <span>3. 2-min setup</span>
            </div>
            <CardTitle className="text-2xl">Start your {TRIAL_DAYS}-day free trial</CardTitle>
            <CardDescription>
              Set up your properties, units, payment details, and automated reminders. No upfront payment needed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Full name or business name</FormLabel>
                      <FormControl>
                        <Input placeholder="Mutale Banda" autoComplete="name" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email address</FormLabel>
                      <FormControl>
                        <Input type="email" placeholder="owner@company.co.zm" autoComplete="email" {...field} />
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
                        <Input
                          type="password"
                          placeholder="At least 6 characters"
                          autoComplete="new-password"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="accept"
                  render={({ field }) => (
                    <FormItem>
                      <div className="flex items-start gap-3 rounded-lg border border-border p-3">
                        <FormControl>
                          <Checkbox checked={field.value} onCheckedChange={field.onChange} className="mt-0.5" />
                        </FormControl>
                        <FormLabel className="text-xs font-normal leading-relaxed text-muted-foreground">
                          I agree to the{' '}
                          <Link
                            href="/terms"
                            target="_blank"
                            rel="noopener"
                            className="font-semibold text-foreground underline"
                          >
                            Terms of Service
                          </Link>{' '}
                          and{' '}
                          <Link
                            href="/privacy"
                            target="_blank"
                            rel="noopener"
                            className="font-semibold text-foreground underline"
                          >
                            Privacy Policy
                          </Link>
                          , and consent to my details being stored by Mwine&apos;s providers outside Zambia. I can
                          withdraw my consent at any time.
                        </FormLabel>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <Button type="submit" className="w-full" disabled={isLoading}>
                  {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Create Owner Account
                </Button>
              </form>
            </Form>
            <div className="mt-4 text-center text-sm">
              Already have an account?{' '}
              <Link href="/login" className="font-semibold underline">
                Sign in
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="w-full max-w-md border-border shadow-none">
          <CardHeader>
            <CardTitle className="text-2xl">Welcome, Tenant</CardTitle>
            <CardDescription>
              Tenants never need an email account or password on Mwine. Your access is linked directly to your mobile
              number.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2.5 rounded-lg border border-border bg-muted/30 p-3.5 text-xs">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <div>
                  <p className="font-semibold text-foreground">Already renting at a Mwine property?</p>
                  <p className="text-muted-foreground">
                    Enter the phone number your landlord has on file below to get a 6-digit SMS code and open your
                    portal.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="font-semibold text-foreground">Applying for a flat, room, or shop?</p>
                  <p className="text-muted-foreground">
                    Scan the <strong>Apply QR code</strong> posted at the property or open the link shared by the
                    landlord.
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={onTenantContinue} className="space-y-3">
              <div>
                <Label htmlFor="signup-tenant-phone">Your mobile phone number</Label>
                <Input
                  id="signup-tenant-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="0977 123 456"
                  value={tenantPhone}
                  onChange={(e) => setTenantPhone(e.target.value)}
                  className="mt-1.5"
                />
              </div>
              <Button type="submit" className="w-full">
                Continue to Tenant SMS Sign-In
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </form>

            <p className="text-center text-xs text-muted-foreground">
              Manage properties instead?{' '}
              <button
                type="button"
                onClick={() => setRole('owner')}
                className="font-semibold text-foreground underline"
              >
                Start a landlord free trial
              </button>
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
