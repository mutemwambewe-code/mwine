'use client';

import { useState } from 'react';
import { signOutAndClear } from '@/firebase/sign-out';
import { Loader2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useAuth, useFirestore, useUser } from '@/firebase';
import { useSubscription } from '@/hooks/use-subscription';
import { acceptLegalTerms } from '@/app/actions/legal';
import { LEGAL_VERSION } from '@/lib/legal/company';

/**
 * Asks an account holder to accept the current Terms of Service and Privacy
 * Policy when they have not yet accepted this version: accounts made before
 * the documents existed, and everyone after a change. It cannot be dismissed;
 * the alternative is to sign out.
 */
export function LegalConsentPrompt() {
  const auth = useAuth();
  const firestore = useFirestore();
  const { user } = useUser();
  const { userProfile, isLoading } = useSubscription();
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Hides the prompt at once, while the profile listener catches up.
  const [accepted, setAccepted] = useState(false);

  const open = Boolean(user) && !isLoading && !accepted && userProfile?.legal_consent?.version !== LEGAL_VERSION;
  if (!open) return null;

  const accept = async () => {
    if (!user) return;
    setSaving(true);
    setError('');
    const result = await acceptLegalTerms(await user.getIdToken(), 'prompt').catch(() => ({
      ok: false as const,
      message: 'We could not save your acceptance. Check your connection and try again.',
    }));
    setSaving(false);
    if (result.ok) setAccepted(true);
    else setError(result.message);
  };

  return (
    <AlertDialog open>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Our Terms and Privacy Policy</AlertDialogTitle>
          <AlertDialogDescription>
            Please read and accept them to keep using your account. They explain how billing and refunds work, how we handle
            your data and your tenants&apos; data, and the rights you and your tenants have.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="flex items-start gap-3 rounded-lg border border-border p-3">
          <Checkbox id="legal-accept" checked={agreed} onCheckedChange={(checked) => setAgreed(checked === true)} className="mt-0.5" />
          <label htmlFor="legal-accept" className="text-sm leading-relaxed text-muted-foreground">
            I agree to the{' '}
            <a href="/terms" target="_blank" rel="noopener" className="font-semibold text-foreground underline">
              Terms of Service
            </a>{' '}
            and{' '}
            <a href="/privacy" target="_blank" rel="noopener" className="font-semibold text-foreground underline">
              Privacy Policy
            </a>
            , and consent to my details being stored by Assetta&apos;s providers outside Zambia. I can withdraw my consent at any time.
          </label>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}

        <AlertDialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => void signOutAndClear(auth, firestore)}>
            Sign out
          </Button>
          <Button onClick={accept} disabled={!agreed || saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Agree and continue
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
