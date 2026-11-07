'use client';

import React from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { AlertCircle, ReceiptText } from 'lucide-react';
import { useSubscription } from '@/hooks/use-subscription';
import { Badge } from '../ui/badge';
import { format } from 'date-fns';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import Link from 'next/link';
import { PlanChooser } from './plan-chooser';

export function BillingClient() {
  const { userProfile, subscription, isLoading } = useSubscription();

  if (isLoading || !userProfile) {
    return <div>Loading billing information...</div>;
  }

  const { isTrial, isActive } = subscription;

  return (
    <div className="space-y-8">
      <Card>
        <CardHeader>
          <CardTitle>Current Subscription</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-4">
            <Badge variant={isActive || isTrial ? 'success' : 'destructive'}>{subscription.status}</Badge>
            <p className="font-semibold">{subscription.plan ? `${subscription.plan.charAt(0).toUpperCase() + subscription.plan.slice(1)} Plan` : 'No Active Plan'}</p>
          </div>
          {isTrial && subscription.trial_end_date && (
            <p className="text-muted-foreground">Your free trial ends on <span className="font-bold text-foreground">{format(new Date(subscription.trial_end_date), 'PPP')}</span>.</p>
          )}
          {isActive && subscription.current_period_end && (
            <p className="text-muted-foreground">Your subscription will renew on <span className="font-bold text-foreground">{format(new Date(subscription.current_period_end), 'PPP')}</span>.</p>
          )}
          {!isActive && !isTrial && (
            <p className="text-destructive">Your subscription is inactive. Please choose a plan to continue using Assetta&apos;s features.</p>
          )}
        </CardContent>
      </Card>

      {!userProfile.email && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Email Required</AlertTitle>
          <AlertDescription>
            An email address is required to subscribe. Please <Link href="/settings" className="font-bold underline">add one to your account</Link>.
          </AlertDescription>
        </Alert>
      )}

      <PlanChooser userProfile={userProfile} />

      <Card>
        <CardHeader>
          <CardTitle>Payment History</CardTitle>
          <CardDescription>A record of your subscription payments.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-center py-10 border-2 border-dashed rounded-lg bg-muted/50">
            <ReceiptText className="mx-auto h-10 w-10 text-muted-foreground" />
            <h3 className="mt-4 text-lg font-semibold">No Payments Yet</h3>
            <p className="mt-1 text-sm text-muted-foreground">Your payment history will appear here once you subscribe.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
