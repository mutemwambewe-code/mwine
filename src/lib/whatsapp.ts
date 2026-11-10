/**
 * WhatsApp click-to-chat: opens a chat with the tenant, the message already
 * written, in the landlord's own WhatsApp (app or web). Free and needs no
 * account with Meta; the landlord presses send. Automated WhatsApp messages
 * need the WhatsApp Business Platform, which is a separate setup.
 */
import { phoneKey } from '@/lib/phone';

/** Longest text WhatsApp reliably accepts in a link. */
const MAX_TEXT = 3000;

export function whatsappLink(phone: unknown, text: string): string | null {
  const key = phoneKey(phone);
  if (!key) return null;
  return `https://wa.me/${key.slice(1)}?text=${encodeURIComponent(text.slice(0, MAX_TEXT))}`;
}
