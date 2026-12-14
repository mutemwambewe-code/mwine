import type { Tenant } from '@/lib/types';

/**
 * Role-based access control (RBAC) for Mwine accounts:
 *
 * - Owner: full control, including billing, plan changes, deleting properties,
 *   full account export, and inviting/removing team members.
 * - Manager: add/edit tenants, record payments, send SMS & email, view reports;
 *   cannot change plans, view billing, delete properties, or manage users.
 * - Caretaker: log maintenance and utility readings, view the tenant list;
 *   cannot see payment amounts or arrears, record payments, or send bulk messages.
 *
 * Roles can be scoped to specific `propertyIds` (empty array = all properties on the account).
 */

export type AccountRole = 'owner' | 'manager' | 'caretaker';

export type RolePermission =
  | 'manage_billing'
  | 'manage_team'
  | 'delete_property'
  | 'export_all_data'
  | 'manage_properties'
  | 'manage_tenants'
  | 'record_payments'
  | 'delete_payments'
  | 'view_financials'
  | 'send_messages'
  | 'send_bulk_messages'
  | 'view_reports'
  | 'log_maintenance'
  | 'log_utilities'
  | 'view_tenants';

const ROLE_PERMISSIONS: Record<AccountRole, readonly RolePermission[]> = {
  owner: [
    'manage_billing',
    'manage_team',
    'delete_property',
    'export_all_data',
    'manage_properties',
    'manage_tenants',
    'record_payments',
    'delete_payments',
    'view_financials',
    'send_messages',
    'send_bulk_messages',
    'view_reports',
    'log_maintenance',
    'log_utilities',
    'view_tenants',
  ],
  manager: [
    'manage_properties',
    'manage_tenants',
    'record_payments',
    'view_financials',
    'send_messages',
    'send_bulk_messages',
    'view_reports',
    'log_maintenance',
    'log_utilities',
    'view_tenants',
  ],
  caretaker: [
    'log_maintenance',
    'log_utilities',
    'view_tenants',
  ],
};

export const INVITABLE_ROLES: readonly {
  value: Exclude<AccountRole, 'owner'>;
  label: string;
  canDo: string;
  cannotDo: string;
}[] = [
  {
    value: 'manager',
    label: 'Manager',
    canDo: 'Add and edit tenants, record payments, send SMS & email, view reports',
    cannotDo: 'Change the plan, view billing, delete properties, or manage team members',
  },
  {
    value: 'caretaker',
    label: 'Caretaker',
    canDo: 'Log maintenance and utility readings, view the tenant list',
    cannotDo: 'See payment amounts or arrears, record payments, or send bulk messages',
  },
] as const;

export type TeamMemberRecord = {
  id: string;
  ownerUid: string;
  memberUid?: string | null;
  name: string;
  email: string;
  phone: string;
  role: Exclude<AccountRole, 'owner'>;
  /** Empty array means access to all properties on the owner's account; otherwise restricted to these property IDs. */
  propertyIds: string[];
  status: 'invited' | 'active';
  invitedAt: string;
  updatedAt: string;
};

export type AuditAction =
  | 'payment_recorded'
  | 'payment_edited'
  | 'payment_deleted'
  | 'member_invited'
  | 'member_removed';

export type AccountAuditEntry = {
  id: string;
  ownerUid: string;
  actorUid: string;
  actorName: string;
  action: AuditAction;
  targetSummary: string;
  createdAt: string;
};

export function canPerform(role: AccountRole, permission: RolePermission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/**
 * Checks whether a team assignment grants access to a specific property.
 * Owners and assignments with an empty `propertyIds` array cover all properties.
 */
export function canAccessProperty(
  assignment: { role: AccountRole; propertyIds?: readonly string[] },
  propertyId: string
): boolean {
  if (assignment.role === 'owner') return true;
  const scoped = assignment.propertyIds ?? [];
  if (scoped.length === 0) return true;
  return scoped.includes(propertyId);
}

/**
 * Strips sensitive payment amounts, arrears, and payment history when a
 * Caretaker views the tenant list, enforcing Mwine's role privacy boundary.
 */
export function maskTenantForRole(tenant: Tenant, role: AccountRole): Tenant {
  if (canPerform(role, 'view_financials')) return tenant;
  return {
    ...tenant,
    rentAmount: 0,
    balance: 0,
    paymentHistory: [],
    paymentHistorySummary: '',
  };
}
