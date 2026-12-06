import type { Session as ScopeSession, TenantSummary } from '../../../src/lib/contracts/types/api.ts';

export interface HostSession extends ScopeSession {
  user: { id: string; username: string; email?: string | null; email_verified_at?: string | null; full_name?: string; first_name?: string; last_name?: string; has_avatar?: boolean; is_system_admin: boolean };
  tenants: (TenantSummary & { role: 'member' | 'tenant_admin' | 'system_admin'; is_member?: boolean })[];
  subscription?: { banner: string; status: string } | null;
  demo_mode?: boolean;
  can_edit_blog?: boolean;
}
