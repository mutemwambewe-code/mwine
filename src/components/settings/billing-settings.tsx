
'use client';

import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useSubscription } from '@/hooks/use-subscription';
import { useUser } from '@/firebase/provider';
import { format } from 'date-fns';
import { Loader2, ShieldCheck } from 'lucide-react';
import Link from 'next/link';

export function BillingSettings() {
    const { user } = useUser();
    const { subscription, isLoading } = useSubscription();

    if (isLoading) {
        return <div className="flex justify-center p-6"><Loader2 className="h-6 w-6 animate-spin" /></div>;
    }

    // Use state from hook
    const isAdmin = subscription.isAdmin;
    const isTrialing = subscription.isTrial;
    let trialDaysLeft = 0;

    if (isTrialing && subscription.trial_end_date) {
        const trialEnd = new Date(subscription.trial_end_date).getTime();
        const now = Date.now();
        trialDaysLeft = Math.max(0, Math.ceil((trialEnd - now) / (1000 * 3600 * 24)));
    }

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <div className="flex items-center justify-between">
                        <div>
                            <CardTitle>Subscription Status</CardTitle>
                            <CardDescription>Manage your Mwine subscription and billing details.</CardDescription>
                        </div>
                        {isAdmin && (
                            <Badge variant="outline" className="border-purple-500 text-purple-700 gap-1">
                                <ShieldCheck className="h-3 w-3" />
                                Admin Mode
                            </Badge>
                        )}
                    </div>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="flex items-center justify-between p-4 border rounded-lg bg-muted/50">
                        <div className="space-y-1">
                            <p className="font-medium">Current Plan</p>
                            <div className="flex items-center gap-2">
                                <span className="text-2xl font-bold">
                                    {subscription.isActive ? 'Active Plan' : 'Free Trial'}
                                </span>
                                {subscription.isActive ? (
                                    <Badge variant="success">Active {isAdmin ? '(Admin)' : ''}</Badge>
                                ) : isTrialing ? (
                                    <Badge variant="secondary" className="bg-primary/10 text-primary">
                                        {trialDaysLeft <= 3 ? `Your trial is nearly done (${trialDaysLeft}d left)` : `${trialDaysLeft} Days Left`}
                                    </Badge>
                                ) : (
                                    <Badge variant="destructive">Expired</Badge>
                                )}
                            </div>
                        </div>
                    </div>

                    {!subscription.isActive ? (
                        <div className="bg-yellow-50 border-yellow-200 border p-4 rounded-md text-sm text-yellow-800">
                            <p className="font-semibold mb-1">{isTrialing ? 'Ready to make Mwine yours?' : 'Continue with Mwine'}</p>
                            <p>Choose a plan built around your units and messages to keep everything running smoothly.</p>
                            <Button asChild className="mt-3 w-full sm:w-auto">
                                <Link href="/billing">{isTrialing ? 'Commit to Mwine' : 'Continue with Mwine'}</Link>
                            </Button>
                        </div>
                    ) : (
                        <div className="text-sm text-muted-foreground">
                            Next billing date: <span className="font-medium text-foreground">{subscription.current_period_end ? format(new Date(subscription.current_period_end), 'PPP') : 'N/A'}</span>
                        </div>
                    )}
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Payment History</CardTitle>
                    <CardDescription>Recent transactions via Lenco Pay.</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="text-sm text-muted-foreground italic text-center py-4">
                        No recent transactions found.
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
