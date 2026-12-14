'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Frown, Loader2, Meh, Smile, X } from 'lucide-react';
import { sendFeedbackEmail } from '@/app/actions/send-feedback-email';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { useUser } from '@/firebase';
import { useSubscription } from '@/hooks/use-subscription';
import { useToast } from '@/hooks/use-toast';
import {
  TRIAL_ENDING_NOTICE_DAYS,
  readTrialCheckinState,
  recordTrialCheckinHandled,
  shouldShowTrialCheckin,
  trialDaysRemaining,
  type TrialCheckinState,
  type TrialSentiment,
} from '@/lib/trial-feedback';
import { cn } from '@/lib/utils';

const storageKey = (uid: string) => `mwine_trial_checkin:${uid}`;

function loadState(uid: string): TrialCheckinState {
  try {
    return readTrialCheckinState(JSON.parse(localStorage.getItem(storageKey(uid)) ?? 'null'));
  } catch {
    return { lastHandledMilestone: 0 };
  }
}

function saveState(uid: string, state: TrialCheckinState) {
  try {
    localStorage.setItem(storageKey(uid), JSON.stringify(state));
  } catch {
    // Ignore storage failures in private browsing.
  }
}

const SENTIMENT_OPTIONS: { value: TrialSentiment; label: string; icon: typeof Smile }[] = [
  { value: 'great', label: 'Loving it', icon: Smile },
  { value: 'okay', label: 'Pretty good', icon: Meh },
  { value: 'needs_work', label: 'Needs work', icon: Frown },
];

/**
 * Dismissible dashboard banner for the 5-day trial feedback loop and gentle
 * trial-ending / grace reminders. Never a blocking pop-up.
 */
export function TrialCheckinBanner() {
  const { user } = useUser();
  const { userProfile, subscription, isLoading } = useSubscription();
  const { toast } = useToast();

  const [state, setState] = useState<TrialCheckinState | null>(null);
  const [sentiment, setSentiment] = useState<TrialSentiment | null>(null);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [endingDismissed, setEndingDismissed] = useState(false);

  useEffect(() => {
    if (!user) {
      setState(null);
      return;
    }
    setState(loadState(user.uid));
  }, [user]);

  const now = useMemo(() => new Date(), []);

  if (isLoading || !user || !state || subscription.isAdmin || subscription.isActive) {
    return null;
  }

  const activeMilestone = subscription.isTrial
    ? shouldShowTrialCheckin(state, userProfile?.trial_start_date, subscription.trial_end_date, now)
    : null;
  const daysLeft = subscription.isTrial ? trialDaysRemaining(subscription.trial_end_date, now) : null;

  // 1. Every ~5 days during the trial: friendly feedback check-in + soft commit prompt.
  if (activeMilestone !== null) {
    const dismiss = () => {
      const next = recordTrialCheckinHandled(state, activeMilestone, new Date());
      saveState(user.uid, next);
      setState(next);
    };

    const submit = async () => {
      if (!sentiment || sending) return;
      setSending(true);
      try {
        const res = await sendFeedbackEmail(await user.getIdToken(), comment, {
          source: 'trial_checkin',
          sentiment,
          trialDay: activeMilestone,
        });
        if (!res.success) throw new Error(res.message);
        const next = recordTrialCheckinHandled(state, activeMilestone, new Date(), sentiment);
        saveState(user.uid, next);
        setState(next);
        toast({
          title: 'Thank you for sharing',
          description: 'Your feedback goes directly to the founder so we can keep improving Mwine.',
        });
      } catch {
        toast({
          variant: 'destructive',
          title: 'Could not send right now',
          description: 'Please try again in a moment.',
        });
      } finally {
        setSending(false);
      }
    };

    return (
      <Card className="border-primary/20 bg-card" role="region" aria-label="Trial check-in">
        <CardContent className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#B8480A]">
                Day {activeMilestone} check-in
              </p>
              <h2 className="mt-0.5 text-base font-bold text-foreground">How are you finding Mwine so far?</h2>
            </div>
            <button
              type="button"
              onClick={dismiss}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Dismiss check-in"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="How are you finding Mwine?">
            {SENTIMENT_OPTIONS.map(({ value, label, icon: Icon }) => {
              const selected = sentiment === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setSentiment(value)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors',
                    selected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background text-foreground hover:border-primary/40'
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {label}
                </button>
              );
            })}
          </div>

          {sentiment && (
            <div className="mt-3 space-y-2.5 animate-in fade-in duration-200">
              <Textarea
                rows={2}
                maxLength={1000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={
                  sentiment === 'great'
                    ? 'Anything you are especially enjoying? (optional)'
                    : 'What would make Mwine work better for your properties? (optional)'
                }
                aria-label="Optional comment"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={dismiss}>
                  Not now
                </Button>
                <Button type="button" size="sm" onClick={() => void submit()} disabled={sending}>
                  {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Send feedback
                </Button>
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Ready to make Mwine yours?</span> Remaining trial days
              carry over onto your plan.
            </p>
            <Button asChild size="sm" variant="outline" className="shrink-0">
              <Link href="/billing">
                Commit to Mwine
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden />
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // 2. Final 3 days of trial (or grace period): calm, friendly commitment banner.
  if (subscription.isTrial && daysLeft !== null && daysLeft <= TRIAL_ENDING_NOTICE_DAYS && !endingDismissed) {
    return (
      <Card className="border-[#F97420]/40 bg-[#F97420]/5" role="region" aria-label="Trial ending soon">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground">
              Your trial is nearly done ({daysLeft === 0 ? 'ends today' : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`})
            </p>
            <p className="text-xs text-muted-foreground">
              Ready to make Mwine yours? Choose your plan anytime — any remaining trial days carry over.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button asChild size="sm" className="bg-brand-orange font-bold text-brand-navy hover:bg-[#FF8A3D]">
              <Link href="/billing">
                Continue with Mwine
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden />
              </Link>
            </Button>
            <button
              type="button"
              onClick={() => setEndingDismissed(true)}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Dismiss reminder"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return null;
}
