import type { AppRoute } from './routes.ts';
import type { HostSession } from './session.ts';

export const isSystemAdmin = (session: HostSession) => session.user.is_system_admin;
export const isTenantAdmin = (session: HostSession) => !!session.selected_tenant_id &&
  (isSystemAdmin(session) || session.tenants.some(tenant => tenant.id === session.selected_tenant_id && tenant.role === 'tenant_admin'));
export const operatorReadOnly = (session: HostSession) => /queries are read-only/i.test(session.subscription?.banner ?? '');

/** Same predicates drive menu visibility and server route authorization. */
export function routeAccess(route: AppRoute, session: HostSession | null) {
  if (route.access === 'public') return { allowed: true, canEdit: false };
  if (!session) return { allowed: false, canEdit: false };
  const mutable = !session.demo_mode && !operatorReadOnly(session);
  if (route.access === 'system-admin') {
    const allowed = isSystemAdmin(session) && !session.demo_mode;
    return { allowed, canEdit: allowed };
  }
  if (route.access === 'blog-editor') {
    const allowed = !session.demo_mode && (isSystemAdmin(session) || !!session.can_edit_blog);
    return { allowed, canEdit: allowed };
  }
  if (route.area === 'platform') {
    const demoRoutes = ['/platform', '/platform/ingest', '/platform/fanout', '/platform/services', '/platform/members', '/platform/keys', '/platform/audit', '/platform/storage'];
    const allowed = (route.access === 'platform-reader' || isTenantAdmin(session)) &&
      (!session.demo_mode || demoRoutes.includes(route.href));
    // Billing recovery remains available when other organization writes are read-only.
    const canMutate = route.href === '/platform/billing' ? !session.demo_mode : mutable;
    return { allowed, canEdit: allowed && isTenantAdmin(session) && canMutate };
  }
  return { allowed: true, canEdit: route.area === 'account' ? !session.demo_mode : mutable && !!session.selected_tenant_id };
}
