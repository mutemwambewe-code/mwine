/**
 * What the public pages may show about a code or a tracked report. Kept apart
 * from resolve.ts (which uses the Admin SDK) so pages and client components can
 * import these types without pulling in server code.
 */
import type { CustomPropertyVocabulary, PropertyUnit, TicketStatus } from '@/lib/types';

export type PublicProperty = {
  name: string;
  location: string;
  type: string;
  customVocabulary?: CustomPropertyVocabulary;
};

export type PublicApplyView = {
  type: 'apply';
  property: PublicProperty;
  waitingList: boolean;
  /** The landlord or manager as they named themselves: the person the form sends details to. Empty if unnamed. */
  controllerName: string;
};

export type PublicReportView = {
  type: 'report';
  property: PublicProperty;
  /** Null when the property's units have no names yet, so the reporter types theirs. */
  units: PropertyUnit[] | null;
  /** The landlord or manager as they named themselves. Empty if unnamed. */
  controllerName: string;
  /** A number the owner chose to show for emergencies, as +260…; null when they have not. */
  emergencyPhone: string | null;
};

export type PublicQrView = PublicApplyView | PublicReportView;

export type PublicTrackingView = {
  reference: string;
  category: string;
  status: TicketStatus;
  updatedAt: string;
};
