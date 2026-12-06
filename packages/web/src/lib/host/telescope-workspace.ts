export const TELESCOPE_TENANT_HEADER = 'x-corridora-tenant-id';

export interface TelescopeWorkspace {
  id: string;
  name: string;
  role: 'member' | 'tenant_admin';
}

export function isTelescopeWorkspaceId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
}

export function telescopeWorkspaces(tenants: readonly {
  id: string; name: string; role: string; is_member?: boolean; is_active?: boolean; member_role?: string | null;
}[] = []): TelescopeWorkspace[] {
  const workspaces: TelescopeWorkspace[] = [];
  for (const tenant of tenants) {
    const role = tenant.member_role ?? tenant.role;
    if (isTelescopeWorkspaceId(tenant.id) && tenant.is_member !== false && tenant.is_active !== false
      && (role === 'member' || role === 'tenant_admin')) {
      workspaces.push({ id: tenant.id, name: tenant.name, role });
    }
  }
  return workspaces;
}

export function telescopeWorkspaceQuery(params: URLSearchParams): string | undefined {
  const values = params.getAll('workspace');
  if (values.length === 0) return undefined;
  const [workspace] = values;
  if (values.length !== 1 || !isTelescopeWorkspaceId(workspace)) throw new Error('Choose a valid workspace.');
  return workspace;
}

/** Preserves a trusted application's relative or absolute navigation destination. */
export function telescopeWorkspaceHref(href: string, workspace?: string): string {
  const url = new URL(href, 'https://corridora.ai');
  if (workspace) url.searchParams.set('workspace', workspace);
  else url.searchParams.delete('workspace');
  return href.startsWith('/') ? url.pathname + url.search + url.hash : url.href;
}
