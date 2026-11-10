'use client';

import { useState } from 'react';
import { Loader2, MessageCircleHeart } from 'lucide-react';
import { sendFeedbackEmail } from '@/app/actions/send-feedback-email';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';

/** Feedback any time, so the occasional prompt never has to be the only way in. */
export function FeedbackCard() {
  const { user } = useUser();
  const { toast } = useToast();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!user || !text.trim() || sending) return;
    setSending(true);
    try {
      const result = await sendFeedbackEmail(await user.getIdToken(), text, { source: 'settings' });
      if (!result.success) throw new Error(result.message);
      setText('');
      toast({ title: 'Thank you', description: 'Your feedback goes straight to the people building Assetta.' });
    } catch (error) {
      toast({ variant: 'destructive', title: 'Not sent', description: error instanceof Error ? error.message : 'Please try again.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <Card className="border-border/50 shadow-xl shadow-primary/5">
      <CardHeader className="pb-4">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
          <MessageCircleHeart className="h-5 w-5 text-primary" />
        </div>
        <CardTitle className="text-xl">Share feedback</CardTitle>
        <CardDescription>An idea, a frustration or something you love. It goes straight to the team, and we read every message.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Textarea rows={4} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)}
          placeholder="For example: it would help if I could export reports for a custom date range." aria-label="Your feedback" />
        <div className="flex justify-end">
          <Button onClick={() => void send()} disabled={!text.trim() || sending}>
            {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Send feedback
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
