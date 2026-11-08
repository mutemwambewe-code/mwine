import { Home, Users, MessageSquare, BarChart, Settings, type LucideIcon, Building, ReceiptText, Landmark, Zap, Inbox } from 'lucide-react';

export type NavLink = {
  href: string;
  label: string;
  icon: LucideIcon;
  isPrimary?: boolean;
  /** Shows the count of new requests next to the link. */
  showsRequestCount?: boolean;
};

export const navLinks: NavLink[] = [
  { href: '/dashboard', label: 'Dashboard', icon: Home },
  { href: '/properties', label: 'Properties', icon: Building, isPrimary: true },
  { href: '/tenants', label: 'Tenants', icon: Users },
  { href: '/requests', label: 'Requests', icon: Inbox, showsRequestCount: true },
  { href: '/utilities', label: 'Utilities', icon: ReceiptText },
  { href: '/communication', label: 'Communication', icon: MessageSquare },
  { href: '/automations', label: 'Automations', icon: Zap },
  { href: '/reports', label: 'Reports', icon: BarChart },
  { href: '/tax', label: 'Tax', icon: Landmark },
];

export const settingsLink: NavLink = {
  href: '/settings',
  label: 'Settings',
  icon: Settings,
};
