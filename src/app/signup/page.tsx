'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { useAuth, useFirestore } from '@/firebase';
import { acceptLegalTerms } from '@/app/actions/legal';
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { UserProfile } from '@/lib/types';
import { TRIAL_DAYS } from '@/lib/pricing';
import { sendVerificationEmail } from '@/lib/verification-email';

const formSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters.'),
  email: z.string().email('Invalid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
  // Written consent, given by a clear action (Data Protection Act, s15).
  accept: z.boolean().refine((value) => value, 'Please accept the Terms of Service and Privacy Policy to continue.'),
});

type FormData = z.infer<typeof formSchema>;

export default function SignupPage() {
  const [isLoading, setIsLoading] = useState(false);
  const auth = useAuth();
  const firestore = useFirestore();
  const router = useRouter();
  const { toast } = useToast();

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
        role: 'USER', // Default role is USER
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

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <div className="mb-8 flex w-full max-w-sm flex-col items-center gap-2">
        <Image src="/login-heading.png" width={240} height={60} alt="Assetta" />
        <p className="text-muted-foreground text-center">Your assets - optimized.</p>
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-2xl">Sign Up</CardTitle>
          <CardDescription>Create your account, then verify your email to start your {TRIAL_DAYS}-day free trial.</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Name</FormLabel>
                    <FormControl>
                      <Input placeholder="John Doe" {...field} />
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
                    <FormLabel>Email</FormLabel>
                    <FormControl>
                      <Input type="email" placeholder="m@example.com" {...field} />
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
              <FormField
                control={form.control}
                name="accept"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-start gap-3 space-y-0 rounded-lg border border-border p-3">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={(checked) => field.onChange(checked === true)}
                        className="mt-0.5"
                      />
                    </FormControl>
                    <div className="space-y-1">
                      <FormLabel className="text-xs font-normal leading-relaxed text-muted-foreground">
                        I agree to the{' '}
                        <a href="/terms" target="_blank" rel="noopener" className="font-semibold text-foreground underline">
                          Terms of Service
                        </a>{' '}
                        and{' '}
                        <a href="/privacy" target="_blank" rel="noopener" className="font-semibold text-foreground underline">
                          Privacy Policy
                        </a>
                        , and consent to my details being stored by Assetta&apos;s providers outside Zambia. I can withdraw my consent at any time.
                      </FormLabel>
                      <FormMessage />
                    </div>
                  </FormItem>
                )}
              />
              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Sign Up
              </Button>
            </form>
          </Form>
          <div className="mt-4 text-center text-sm">
            Already have an account?{' '}
            <Link href="/login" className="underline">
              Sign in
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}


