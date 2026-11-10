'use client';

import { useState } from 'react';
import { Check, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import { whatsappLink } from '@/lib/whatsapp';
import type { Tenant } from '@/lib/types';
import { useMessageLog } from './message-log-provider';

/**
 * Sends the composed message through the landlord's own WhatsApp: one chat per
 * tenant, the message already written, and a line in Message Logs for each.
 * WhatsApp opens one chat at a time, so a group becomes a short list to work
 * through.
 */
export function WhatsAppSender({
  recipients,
  personalise,
  disabled,
}: {
  recipients: Tenant[];
  personalise: (tenant: Tenant) => string;
  disabled: boolean;
}) {
  const { addMessageLog } = useMessageLog();
  const { toast } = useToast();
  const [listOpen, setListOpen] = useState(false);
  const [opened, setOpened] = useState<Set<string>>(new Set());

  const open = async (tenant: Tenant) => {
    const text = personalise(tenant);
    const link = whatsappLink(tenant.phone, text);
    if (!link) {
      toast({ variant: 'destructive', title: 'No WhatsApp number', description: `${tenant.name} has no phone number saved that WhatsApp can use.` });
      return;
    }
    window.open(link, '_blank', 'noopener,noreferrer');
    setOpened((current) => new Set(current).add(tenant.id));
    try {
      await addMessageLog({
        id: `wa_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
        tenantId: tenant.id,
        tenantName: tenant.name,
        message: text,
        date: new Date().toISOString(),
        method: 'WhatsApp',
        direction: 'outgoing',
        status: 'Opened in WhatsApp',
      });
    } catch {
      // The chat is already open; a missing log line is not worth interrupting for.
    }
  };

  const start = () => {
    if (recipients.length === 1) void open(recipients[0]);
    else {
      setOpened(new Set());
      setListOpen(true);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" onClick={start} disabled={disabled || recipients.length === 0}>
        <MessageCircle className="mr-2 h-4 w-4 text-[#25D366]" />
        WhatsApp
      </Button>

      <Dialog open={listOpen} onOpenChange={setListOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send on WhatsApp</DialogTitle>
            <DialogDescription>
              WhatsApp opens one chat at a time. Tap each tenant, press send in WhatsApp, then come back for the next. Each message is already written for them.
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-[50vh]">
            <ul className="space-y-2 pr-2">
              {recipients.map((tenant) => {
                const done = opened.has(tenant.id);
                const usable = Boolean(whatsappLink(tenant.phone, ''));
                return (
                  <li key={tenant.id} className="flex items-center gap-3 rounded-lg border p-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{tenant.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{usable ? tenant.phone : 'No usable phone number'}</p>
                    </div>
                    <Button size="sm" variant={done ? 'ghost' : 'default'} disabled={!usable} onClick={() => void open(tenant)}>
                      {done ? <Check className="mr-1 h-4 w-4" /> : <MessageCircle className="mr-1 h-4 w-4" />}
                      {done ? 'Opened' : 'Open chat'}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </ScrollArea>
          <p className="text-xs text-muted-foreground">
            {opened.size} of {recipients.length} opened.
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
}
