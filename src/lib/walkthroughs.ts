import type { PropertyVocabulary } from '@/lib/property-vocabulary';

/**
 * Pure data-driven walkthrough definitions for the Mwine in-app guided tutorial.
 *
 * Each walkthrough is a short list of steps targeting real buttons or nav items
 * via `data-tour="<target>"`. Copy uses the landlord's chosen property vocabulary
 * (e.g. rooms, apartments, shops, offices) and stays to 1-2 short sentences per bubble.
 * New walkthroughs can be added here without changing the tour renderer.
 */

export type WalkthroughId =
  | 'add-property'
  | 'add-tenant'
  | 'record-payment'
  | 'send-message'
  | 'share-qr';

export type WalkthroughStep = {
  /** Matches `[data-tour="<target>"]` on the page. */
  target: string;
  /** Optional fallback target if the primary button is not on the current route. */
  fallbackTarget?: string;
  title: string;
  message: string;
  /** Optional route link so the user can jump directly to the relevant screen. */
  href?: string;
  actionLabel?: string;
};

export type WalkthroughDefinition = {
  id: WalkthroughId;
  title: string;
  summary: string;
  steps: WalkthroughStep[];
};

export const WALKTHROUGH_ORDER: readonly WalkthroughId[] = [
  'add-property',
  'add-tenant',
  'record-payment',
  'send-message',
  'share-qr',
] as const;

export function buildWalkthroughs(vocab: PropertyVocabulary): Record<WalkthroughId, WalkthroughDefinition> {
  const unit = vocab.unitLower;
  const units = vocab.unitPluralLower;
  const occupant = vocab.occupantLower;
  const occupants = vocab.occupantPluralLower;

  return {
    'add-property': {
      id: 'add-property',
      title: 'Add a property',
      summary: `Set up your first property and name its ${units}.`,
      steps: [
        {
          target: 'add-property',
          fallbackTarget: 'properties',
          title: 'Start with your property',
          message: `Tap here to add a property, or open Properties from the side menu. Everything in Mwine hangs off your properties.`,
          href: '/properties?dialog=add-property',
          actionLabel: 'Add property',
        },
        {
          target: 'properties',
          title: 'Choose type and name your spaces',
          message: `Pick the property type first so Mwine adapts to ${units}, then enter your ${units} count and save.`,
          href: '/properties?dialog=add-property',
          actionLabel: 'Open form',
        },
      ],
    },
    'add-tenant': {
      id: 'add-tenant',
      title: `Add a ${occupant}`,
      summary: `Place ${occupants} into ${units}, or let them apply by QR code.`,
      steps: [
        {
          target: 'tenants',
          title: `Open ${vocab.occupantPlural}`,
          message: `Tap ${vocab.occupantPlural} to add someone into a ${unit} with their phone number, rent and lease dates.`,
          href: '/tenants?dialog=add-tenant',
          actionLabel: `Add ${occupant}`,
        },
        {
          target: 'requests',
          title: 'Faster option: share a QR code',
          message: `Print a property QR code so prospective ${occupants} apply on their own phone and land in Requests.`,
          href: '/requests',
          actionLabel: 'Open Requests',
        },
      ],
    },
    'record-payment': {
      id: 'record-payment',
      title: 'Record a payment',
      summary: 'Log rent as it arrives and watch dashboard figures update.',
      steps: [
        {
          target: 'record-payment',
          fallbackTarget: 'tenants',
          title: 'Log a payment in seconds',
          message: `Tap Record Payment to pick a ${occupant}, enter the amount and date, and save.`,
          href: '/tenants',
          actionLabel: 'Go to tenants',
        },
        {
          target: 'dashboard-overview',
          fallbackTarget: 'dashboard',
          title: 'Live figures update immediately',
          message: `Your paid total, arrears and collection rate recalculate automatically the moment you save a payment.`,
          href: '/dashboard',
          actionLabel: 'View dashboard',
        },
      ],
    },
    'send-message': {
      id: 'send-message',
      title: 'Send a message',
      summary: 'Reach one person or a whole building by SMS or email.',
      steps: [
        {
          target: 'send-message',
          fallbackTarget: 'communication',
          title: 'Message by SMS or email',
          message: `Open Communication to pick a ${occupant} or an entire property, write your note or pick a template, and send.`,
          href: '/communication',
          actionLabel: 'Open Communication',
        },
        {
          target: 'automations',
          title: 'Automate monthly reminders',
          message: `Turn on Automations once and Mwine follows up before, on and after due dates automatically.`,
          href: '/automations',
          actionLabel: 'Open Automations',
        },
      ],
    },
    'share-qr': {
      id: 'share-qr',
      title: 'Share your QR code',
      summary: 'Put up posters for applications and maintenance reports.',
      steps: [
        {
          target: 'properties',
          title: 'Find QR codes on any property',
          message: `Open a property and scroll to QR codes to generate Apply and Report codes for your ${units}.`,
          href: '/properties',
          actionLabel: 'Open Properties',
        },
        {
          target: 'requests',
          title: 'Act on incoming scans',
          message: `Download or print the A4 poster. Every application or repair report scanned at your property arrives here.`,
          href: '/requests',
          actionLabel: 'Open Requests',
        },
      ],
    },
  };
}

export function listWalkthroughs(vocab: PropertyVocabulary): WalkthroughDefinition[] {
  const map = buildWalkthroughs(vocab);
  return WALKTHROUGH_ORDER.map((id) => map[id]);
}

export function getWalkthrough(id: WalkthroughId, vocab: PropertyVocabulary): WalkthroughDefinition {
  return buildWalkthroughs(vocab)[id];
}

export function readCompletedWalkthroughs(raw: unknown): WalkthroughId[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<string>(WALKTHROUGH_ORDER);
  return Array.from(new Set(raw.filter((item): item is WalkthroughId => typeof item === 'string' && valid.has(item))));
}

export function markWalkthroughCompleted(completed: readonly WalkthroughId[], id: WalkthroughId): WalkthroughId[] {
  if (completed.includes(id)) return [...completed];
  return [...completed, id];
}

export function nextUnfinishedWalkthrough(completed: readonly WalkthroughId[]): WalkthroughId | null {
  return WALKTHROUGH_ORDER.find((id) => !completed.includes(id)) ?? null;
}
