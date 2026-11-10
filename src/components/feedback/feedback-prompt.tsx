'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Heart, Loader2, X } from 'lucide-react';
import { useUser } from '@/firebase';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { sendFeedbackEmail } from '@/app/actions/send-feedback-email';
import {
  FEEDBACK_SESSION_DELAY_MS,
  readFeedbackState,
  recordAnswer,
  recordSession,
  recordShown,
  shouldAskForFeedback,
  type FeedbackState,
} from '@/lib/feedback-schedule';
import { cn } from '@/lib/utils';

/** Pages where a question would get in the way. Settings has its own feedback card. */
const QUIET_PATHS = ['/billing', '/verify-email', '/login', '/signup', '/settings'];
const RETRY_MS = 30_000;

const storageKey = (uid: string) => `assetta_feedback:${uid}`;

function load(uid: string): FeedbackState {
  try {
    return readFeedbackState(JSON.parse(localStorage.getItem(storageKey(uid)) ?? 'null'));
  } catch {
    return readFeedbackState(null);
  }
}

function save(uid: string, state: FeedbackState) {
  try {
    localStorage.setItem(storageKey(uid), JSON.stringify(state));
  } catch {
    // Private windows can refuse storage; the prompt then simply waits.
  }
}

/**
 * Asks, now and then, how likely someone is to recommend Assetta, with room for
 * a reason. A small card in the corner rather than a dialog, shown on the
 * schedule in src/lib/feedback-schedule.ts. Answers go to the Assetta team.
 */
export function FeedbackPrompt() {
  const { user } = useUser();
  const pathname = usePathname();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [score, setScore] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  useEffect(() => {
    if (!user) return;
    const uid = user.uid;
    const sessionKey = `assetta_feedback_session:${uid}`;
    let state = load(uid);
    try {
      if (!sessionStorage.getItem(sessionKey)) {
        sessionStorage.setItem(sessionKey, '1');
        state = recordSession(state);
        save(uid, state);
      } else {
        return; // Asked about (or not) once per session already.
      }
    } catch {
      return;
    }

    const created = user.metadata.creationTime ? new Date(user.metadata.creationTime) : null;
    if (!shouldAskForFeedback(state, created, new Date())) return;

    let timer = 0;
    const attempt = () => {
      const busy =
        document.visibilityState !== 'visible' ||
        QUIET_PATHS.some((path) => pathRef.current?.startsWith(path)) ||
        Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]'));
      if (busy) {
        timer = window.setTimeout(attempt, RETRY_MS);
        return;
      }
      save(uid, recordShown(load(uid), new Date()));
      setOpen(true);
    };
    timer = window.setTimeout(attempt, FEEDBACK_SESSION_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [user]);

  if (!open || !user) return null;

  const close = (outcome: 'answered' | 'dismissed') => {
    save(user.uid, recordAnswer(load(user.uid), outcome, new Date()));
    setOpen(false);
  };

  const send = async () => {
    if (score === null || sending) return;
    setSending(true);
    try {
      const result = await sendFeedbackEmail(await user.getIdToken(), reason, { score, source: 'prompt' });
      if (!result.success) throw new Error(result.message);
      toast({ title: 'Thank you', description: 'Your answer goes straight to the people building Assetta.' });
      close('answered');
    } catch {
      toast({ variant: 'destructive', title: 'Not sent', description: 'Please try again in a moment.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <aside
      role="complementary"
      aria-label="Feedback"
      className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-2xl border bg-card p-4 shadow-2xl animate-in slide-in-from-bottom-4 fade-in duration-300 sm:bottom-6 sm:right-6"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
          <Heart className="h-4 w-4 text-primary" />
        </div>
        <p className="flex-1 text-sm font-semibold leading-snug">How likely are you to recommend Assetta to another landlord?</p>
        <button type="button" onClick={() => close('dismissed')} className="rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label="Not now">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-11 gap-1" role="radiogroup" aria-label="Score from 0 to 10">
        {Array.from({ length: 11 }, (_, n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={score === n}
            onClick={() => setScore(n)}
            className={cn(
              'h-8 rounded-md border text-xs font-semibold transition-colors',
              score === n ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'
            )}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
        <span>Not likely</span>
        <span>Very likely</span>
      </div>

      {score !== null && (
        <div className="mt-3 space-y-2 animate-in fade-in duration-200">
          <Textarea
            rows={3}
            maxLength={2000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={score >= 9 ? 'What do you value most?' : 'What would make Assetta better for you?'}
            aria-label="Your reason (optional)"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => close('dismissed')}>
              Not now
            </Button>
            <Button type="button" size="sm" onClick={() => void send()} disabled={sending}>
              {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Send
            </Button>
          </div>
        </div>
      )}
    </aside>
  );
}
