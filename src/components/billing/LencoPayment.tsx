'use client';

import { useState, useEffect, useRef } from 'react';
import { loadLencoSdk } from '@/lib/lenco-sdk';
import { Button } from '@/components/ui/button';
import { useUser } from '@/firebase/provider';
import { Loader2 } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { authHeaders } from '@/lib/auth-headers';
import { useRouter } from 'next/navigation';
import { formatKwacha, type PlanSelection } from '@/lib/pricing';

interface LencoPaymentProps {
    amount: number;
    plan: PlanSelection;
    email?: string;
    className?: string;
    reference: string;
    firstName?: string;
    lastName?: string;
    autoOpen?: boolean;
    billing?: {
        streetAddress?: string;
        city?: string;
        state?: string;
        postalCode?: string;
        country?: string;
    };
    onSuccess?: () => void;
    onClose?: () => void;
}

const POLL_INTERVAL_MS = 5000;
const POLL_LIMIT_MS = 3 * 60 * 1000;

/**
 * True while a Lenco payment window is open anywhere on the page. Kept outside
 * the component so a double tap, a re-render or a remount can never open a
 * second window on top of the first.
 */
let widgetOpen = false;

declare global {
    interface Window {
        LencoPay: any;
    }
}

export function LencoPayment({
    amount,
    plan,
    email,
    className,
    reference: initialReference,
    firstName,
    lastName,
    autoOpen = false,
    billing,
    onSuccess,
    onClose
}: LencoPaymentProps) {
    const { user } = useUser();
    const router = useRouter();

    // UI States
    const [status, setStatus] = useState<'idle' | 'initiating' | 'pending' | 'verifying' | 'success' | 'failed'>('idle');
    const [currentReference, setCurrentReference] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [waitedTooLong, setWaitedTooLong] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);
    const hasAutoOpenedRef = useRef(false);
    const isInitiatingRef = useRef(false);
    const verifyInFlightRef = useRef(false);

    // Sync reference only if idle
    useEffect(() => {
        if (status === 'idle') {
            setCurrentReference(initialReference);
        }
    }, [initialReference, status]);

    // Check status on mount
    useEffect(() => {
        if (user?.uid) {
            checkStatus();
        }
    }, [user?.uid]);

    // Leaving the page while the window is open must not block the next payment.
    useEffect(() => () => {
        widgetOpen = false;
    }, []);

    // While a payment waits for confirmation, check quietly every few seconds, so a
    // payment approved on the phone shows here without the user doing anything.
    useEffect(() => {
        if (status !== 'pending' || !currentReference) return;
        setWaitedTooLong(false);
        const startedAt = Date.now();
        const timer = window.setInterval(() => {
            if (Date.now() - startedAt > POLL_LIMIT_MS) {
                window.clearInterval(timer);
                setWaitedTooLong(true);
                return;
            }
            verifyPayment(currentReference, { silent: true });
        }, POLL_INTERVAL_MS);
        return () => window.clearInterval(timer);
    }, [status, currentReference]);

    // Auto-open payment widget for first time users
    useEffect(() => {
        if (autoOpen && !hasAutoOpenedRef.current && status === 'idle') {
            hasAutoOpenedRef.current = true;
            const timer = setTimeout(() => {
                handlePayment();
            }, 600);
            return () => clearTimeout(timer);
        }
    }, [autoOpen]);

    /** Tells the server this attempt is over. Best effort: a failure only means it may show as waiting once more. */
    const cancelPayment = async (reference: string) => {
        try {
            await fetch('/api/payments/cancel', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders(user)) },
                body: JSON.stringify({ reference }),
            });
        } catch {
            // Nothing to do: the next payment supersedes it anyway.
        }
    };

    const checkStatus = async () => {
        if (!user?.uid) return;
        try {
            const res = await fetch('/api/payments/status', { headers: await authHeaders(user) });
            if (res.ok) {
                const data = await res.json();
                if (data.status === 'pending' && data.payment?.reference) {
                    // Ask Lenco for the real outcome before showing anything, so a
                    // payment that was cancelled or completed is not shown as waiting.
                    setCurrentReference(data.payment.reference);
                    setStatus('pending');
                    verifyPayment(data.payment.reference, { silent: true });
                }
            }
        } catch (err) {
            console.error("[LencoPayment] Status check failed:", err);
        }
    };

    const handlePayment = async () => {
        if (widgetOpen || isInitiatingRef.current || status === 'initiating' || status === 'verifying') {
            return;
        }

        // Reset state for new attempt
        setError(null);
        setNotice(null);

        if (status === 'pending') {
            await verifyPayment(currentReference!);
            return;
        }

        const publicKey = process.env.NEXT_PUBLIC_LENCO_PUBLIC_KEY;
        if (!publicKey) {
            toast({
                title: "Lenco Configuration Required",
                description: "NEXT_PUBLIC_LENCO_PUBLIC_KEY environment variable is not configured.",
                variant: "destructive"
            });
            return;
        }

        isInitiatingRef.current = true;
        setStatus('initiating');
        try {
            // Load the widget first, so a blocked or slow script does not leave a
            // pending payment record behind.
            await loadLencoSdk();

            // 1. CREATE TRANSACTION IN DB
            const initRes = await fetch('/api/payments/initiate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders(user)) },
                // The payer types their mobile money number into Lenco's window, so none is sent here.
                body: JSON.stringify({ plan })
            });

            const initData = await initRes.json();
            if (!initRes.ok) throw new Error(initData.error || "Failed to start payment");

            const refToUse = initData.reference;
            setCurrentReference(refToUse);

            // 2. OPEN WIDGET
            if (!window.LencoPay) {
                await loadLencoSdk();
            }

            // Lenco ends a window with onSuccess, onClose or onConfirmationPending, and its
            // docs do not promise only one fires, or only once. The first one ends this
            // attempt; any later call is ignored, so a cancel is handled exactly once.
            let ended = false;
            const endWith = <A extends unknown[]>(handler: (...args: A) => void) => (...args: A) => {
                if (ended) return;
                ended = true;
                widgetOpen = false;
                isInitiatingRef.current = false;
                handler(...args);
            };

            widgetOpen = true;
            window.LencoPay.getPaid({
                key: publicKey,
                reference: refToUse,
                email: email || user?.email,
                amount: initData.amount,
                currency: "ZMW",
                // No phone: Lenco would put it in the mobile money box, and payers should
                // start from an empty box and type the number they are paying from.
                customer: {
                    firstName: firstName || user?.displayName?.split(' ')[0] || 'Customer',
                    lastName: lastName || user?.displayName?.split(' ').slice(1).join(' ') || '',
                },
                // Only the reference we created is checked, never one the widget reports.
                onSuccess: endWith(() => {
                    verifyPayment(refToUse);
                }),
                onClose: endWith(() => {
                    void cancelPayment(refToUse);
                    setStatus('idle');
                    setNotice('Payment cancelled. You have not been charged.');
                    if (onClose) onClose();
                }),
                // Lenco also uses this when the window is closed before it has checked the
                // payment, which includes closing without paying. Ask Lenco straight away:
                // a payment that was never started goes back to the Pay button with one
                // notice, instead of showing "waiting for confirmation".
                onConfirmationPending: endWith(() => {
                    setStatus('pending');
                    verifyPayment(refToUse, { silent: true, closedWindow: true });
                }),
            });

        } catch (err: any) {
            console.error("[LencoPayment] handlePayment error:", err);
            widgetOpen = false;
            isInitiatingRef.current = false;
            setStatus('idle');
            setError(err.message);
            toast({ title: "Error", description: err.message, variant: "destructive" });
        }
    };

    const verifyPayment = async (
        ref: string,
        { silent = false, closedWindow = false }: { silent?: boolean; closedWindow?: boolean } = {}
    ) => {
        // One check at a time, so polling and a manual re-check never overlap.
        if (verifyInFlightRef.current) return;
        verifyInFlightRef.current = true;
        if (!silent) setStatus('verifying');
        try {
            const res = await fetch(`/api/payments/verify?reference=${encodeURIComponent(ref)}`, { headers: await authHeaders(user) });
            const data = await res.json().catch(() => ({}));

            if (res.ok && data.success) {
                setStatus('success');
                setError(null);
                toast({ title: "Payment confirmed", description: "Your subscription is active." });
                if (onSuccess) onSuccess();
                router.refresh();
                return;
            }

            // A payment that was declined, cancelled, never started or does not
            // belong to this account is finished: stop waiting and allow a new attempt.
            const finished = ['failed', 'rejected', 'not_started', 'cancelled'].includes(data.status) || res.status === 404;
            if (finished) {
                setStatus('idle');
                const neverStarted = data.status === 'not_started' || data.status === 'cancelled' || res.status === 404;
                if (neverStarted && closedWindow) setNotice('Payment cancelled. You have not been charged.');
                const message = neverStarted
                    ? null
                    : data.status === 'rejected'
                        ? data.message
                        : "This payment was not completed. You can try again whenever you're ready.";
                setError(message);
                if (message) toast({ title: "Payment not completed", description: message, variant: "destructive" });
                return;
            }

            setStatus('pending');
            if (!silent) {
                toast({
                    title: "Waiting for confirmation",
                    description: "Approve the payment on your phone. This page updates by itself once it goes through.",
                });
            }
        } catch (err) {
            setStatus('pending');
            console.error("[LencoPayment] verify error:", err);
        } finally {
            verifyInFlightRef.current = false;
        }
    };

    const isProcessing = status === 'initiating' || status === 'verifying';

    return (
        <div className="flex flex-col gap-2 w-full">
            <Button
                onClick={handlePayment}
                disabled={isProcessing}
                className={className}
                variant={status === 'pending' ? "outline" : "default"}
            >
                {isProcessing ? (
                    <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        {status === 'verifying' ? 'Verifying...' : 'Starting...'}
                    </>
                ) : status === 'pending' ? (
                    'Check Confirmation'
                ) : (
                    `Continue with Mwine (${formatKwacha(amount)})`
                )}
            </Button>

            {status === 'pending' && (
                <div className="flex flex-col gap-1 items-center">
                    <p className="text-[10px] text-primary flex items-center gap-1 text-center">
                        {!waitedTooLong && <Loader2 className="h-2 w-2 animate-spin" />}
                        {waitedTooLong
                            ? "No confirmation yet. If you approved the prompt on your phone, tap Check Confirmation."
                            : "Waiting for confirmation from your mobile money provider."}
                    </p>
                    <button
                        onClick={() => {
                            // The old attempt is cancelled first, so it never comes back as waiting.
                            if (currentReference) void cancelPayment(currentReference);
                            setStatus('idle');
                            setError(null);
                            setNotice('Payment cancelled. If you already approved it on your phone, your plan still activates once it arrives.');
                        }}
                        className="text-[10px] text-muted-foreground underline"
                    >
                        Cancel this payment
                    </button>
                </div>
            )}

            {error && <p className="text-[10px] text-destructive text-center">{error}</p>}
            {!error && notice && status === 'idle' && (
                <p role="status" className="text-xs text-muted-foreground text-center">{notice}</p>
            )}
        </div>
    );
}
