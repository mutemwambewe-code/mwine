
'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useTenants } from './tenant-provider';
import { useToast } from '@/hooks/use-toast';
import type { Tenant, Payment } from '@/lib/types';
import { format } from 'date-fns';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';
import { Info, Loader2 } from 'lucide-react';
import { useUser } from '@/firebase';
import { sendPaymentReceipt } from '@/app/actions/automation';

const formSchema = z.object({
  amount: z.coerce.number().min(1, 'Payment amount must be positive.'),
  date: z.string().min(1, 'Payment date is required.'),
  method: z.enum(['Mobile Money', 'Bank Transfer', 'Cash']),
});

type FormData = z.infer<typeof formSchema>;

interface LogPaymentProps {
  tenant: Tenant;
  children: React.ReactNode;
}

export function LogPayment({ tenant, children }: LogPaymentProps) {
  const [open, setOpen] = useState(false);
  const { logPayment, isInitialized } = useTenants();
  const { toast } = useToast();
  const { user } = useUser();

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      amount: tenant.rentAmount,
      date: format(new Date(), 'yyyy-MM-dd'),
      method: 'Mobile Money',
    },
  });

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen) {
      form.reset({
        amount: tenant.rentAmount,
        date: format(new Date(), 'yyyy-MM-dd'),
        method: 'Mobile Money',
      });
    }
    setOpen(isOpen);
  }

  async function onSubmit(values: FormData) {
    setOpen(false);
    const payment = await logPayment(tenant.id, {
      ...values,
      status: 'completed',
      ...(user
        ? {
            recordedByUid: user.uid,
            recordedByName: user.displayName || user.email || 'Owner',
            recordedAt: new Date().toISOString(),
          }
        : {}),
    });
    toast({
      title: 'Payment Logged!',
      description: `Payment of ZMW ${values.amount.toLocaleString()} for ${tenant.name} has been recorded.`,
    });

    // The server sends a receipt only if automatic receipts are switched on.
    if (payment && user) {
      try {
        const receipt = await sendPaymentReceipt(await user.getIdToken(), tenant.id, payment.id);
        if (receipt.sent) {
          toast({ title: 'Receipt sent', description: receipt.message });
        }
      } catch (error) {
        console.error('Could not send the payment receipt:', error);
      }
    }
  }

  const isAlreadyPaid = tenant.rentStatus === 'Paid';

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Log Payment for {tenant.name}</DialogTitle>
          <DialogDescription>
            Record a new rent payment. Rent: ZMW {tenant.rentAmount.toLocaleString()}.
            {tenant.nextDueDate && ` Next due: ${format(new Date(tenant.nextDueDate), 'PPP')}`}
          </DialogDescription>
        </DialogHeader>
        {isAlreadyPaid && (
          <Alert>
            <Info className="h-4 w-4" />
            <AlertTitle>Paid Up</AlertTitle>
            <AlertDescription>
              This tenant&apos;s rent is paid up. Logging a new payment will extend their next due date.
            </AlertDescription>
          </Alert>
        )}
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
            <FormField
              control={form.control}
              name="amount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Payment Amount (ZMW)</FormLabel>
                  <FormControl>
                    <Input type="number" inputMode="decimal" placeholder="0.00" {...field} value={field.value || ''} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="date"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Payment Date</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="method"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Payment Method</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a payment method" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="Mobile Money">Mobile Money</SelectItem>
                      <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                      <SelectItem value="Cash">Cash</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="submit" disabled={!isInitialized}>
                {!isInitialized && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Payment
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
