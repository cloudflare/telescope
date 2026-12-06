import { routeAccess } from './access.ts';
import { appRoutes, matchAppRoute, systemHomeHref, type AppRoute } from './routes.ts';
import type { HostSession } from './session.ts';
import { USER_LANDING_PAGE_OPTIONS } from '../../../src/lib/contracts/contracts/user-preferences.ts';

function available(route: AppRoute, session: HostSession | null): boolean {
  return route.area === 'operator' && route.implemented === true && route.menu !== false
    && !/[\[\]]/.test(route.href) && routeAccess(route, session).allowed;
}

/** Available choices stay inside the existing account API's preference contract. */
export function availableLandingOptions(session: HostSession | null): { value: string; label: string }[] {
  const routes = new Set(appRoutes.filter(route => available(route, session)).map(route => route.href));
  return USER_LANDING_PAGE_OPTIONS.filter(option => routes.has(option.value)).map(option => ({ ...option }));
}

/** Choose an available first page without changing the user's stored preference. */
export function resolveLandingHref(session: HostSession | null): string {
  if (!session) return '/login';
  if (!session.selected_tenant_id) {
    const systemHome = matchAppRoute(systemHomeHref());
    return systemHome?.access === 'system-admin' && routeAccess(systemHome, session).allowed
      ? systemHome.href : '/tenants';
  }
  // Exact menu routes exclude detail patterns, concrete record paths, and URL
  // query state. Planned pages remain preferences but cannot be landing pages.
  const preferred = appRoutes.find(route => route.href === session.preferences?.landing_page);
  return preferred && available(preferred, session) ? preferred.href : '/observe/logs';
}
