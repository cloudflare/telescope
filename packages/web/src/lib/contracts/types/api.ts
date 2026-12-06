import type { UserPreferences } from '../user-preferences.ts';
// API contracts used by the shared selectors.
export interface TenantSummary { id: string; slug: string; name: string; }
export interface Session {
  selected_tenant_id: string | null;
  selected_tenant: TenantSummary | null;
  tenants: TenantSummary[];
  preferences: UserPreferences;
}
export interface PlatformProject {
  id: string;
  name: string;
  services: { id: string; service_name: string; display_name: string }[];
}
