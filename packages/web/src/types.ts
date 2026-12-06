import type { Session, TenantSummary } from './lib/contracts/types/api.ts';

/** Public profile fields returned by Corridora's shared session service. */
export interface CorridoraUser {
  id: string;
  username: string;
  email?: string | null;
  full_name?: string;
  first_name?: string;
  last_name?: string;
  has_avatar?: boolean;
  is_system_admin: boolean;
}

export interface CorridoraTenant extends TenantSummary {
  role: 'member' | 'tenant_admin' | 'system_admin';
  is_member?: boolean;
  is_active?: boolean;
  member_role?: 'member' | 'tenant_admin';
}

/** Verified shared account and organization context, used by Telescope account pages. */
export interface CorridoraSession extends Session {
  user: CorridoraUser;
  tenants: CorridoraTenant[];
  selected_tenant: CorridoraTenant | null;
  demo_mode: boolean;
  subscription?: { banner: string; status: string } | null;
  can_edit_blog?: boolean;
}
