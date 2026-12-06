export type RouteArea = 'operator' | 'platform' | 'system' | 'account' | 'auth';
export type RouteAccess = 'public' | 'session' | 'platform-reader' | 'tenant-admin' | 'system-admin' | 'blog-editor';
export interface AppRoute {
  href: string;
  label: string;
  group: string;
  area: RouteArea;
  icon: string;
  scope: 'telemetry' | 'organization' | 'none';
  access: RouteAccess;
  description: string;
  menu?: boolean;
  component?: string;
  implemented?: boolean;
  /** False when the page owns its time window, so the shell omits the page-level scope and range toolbar. */
  timeRange?: boolean;
}

const operator = (href: string, label: string, group: string, icon: string, description: string, component?: string, implemented = false): AppRoute =>
  ({ href, label, group, icon, description, component, area: 'operator', scope: 'telemetry', access: 'session', implemented });
const platform = (href: string, label: string, group: string, icon: string, description: string, access: RouteAccess = 'tenant-admin'): AppRoute =>
  ({ href, label, group, icon, description, access, area: 'platform', scope: 'organization', implemented: true });
const system = (href: string, label: string, icon: string, description: string, menu = true): AppRoute =>
  ({ href, label, icon, description, menu, group: 'System', area: 'system', scope: 'none', access: 'system-admin', implemented: true });

export const infrastructureRoutes = [
  { view: 'overview', href: '/infrastructure', label: 'Overview', icon: 'layers', description: 'Find observed resources with availability or capacity findings.' },
  { view: 'resources', href: '/infrastructure/resources', label: 'Resources', icon: 'database', description: 'Browse databases, servers, and other resources sending telemetry.' },
  { view: 'kubernetes', href: '/infrastructure/kubernetes', label: 'Kubernetes', icon: 'box', description: 'Inspect collected cluster, workload, pod, and node evidence.' },
  { view: 'containers', href: '/infrastructure/containers', label: 'Containers', icon: 'box', description: 'Inspect container usage and recorded lifecycle evidence.' },
  { view: 'hosts', href: '/infrastructure/hosts', label: 'Hosts and virtual machines', icon: 'layers', description: 'Inspect host CPU, memory, and filesystem pressure.' },
  { view: 'cloud', href: '/infrastructure/cloud', label: 'Cloud systems', icon: 'globe', description: 'Inspect collected cloud provider measurements and resource identities.' },
  { view: 'networking', href: '/infrastructure/networking', label: 'Networking', icon: 'network', description: 'Inspect interface measurements and recorded network evidence.' },
  { view: 'collection', href: '/infrastructure/collection', label: 'Collection health', icon: 'ingest', description: 'Check observed collection sources and reported collector telemetry.' },
] as const;

/** Canonical page scope from pages.txt; menus, guards and page scaffolds consume it. */
export const appRoutes: AppRoute[] = [
  { ...operator('/investigate', 'Ask', 'Investigate', 'search', 'Ask questions and investigate recorded telemetry.', undefined, true), timeRange: false },
  operator('/investigate/threads', 'Threads', 'Investigate', 'correlation', 'Save and review findings in investigation threads.', 'ThreadWorkspace', true),
  { ...operator('/investigate/threads/[id]', 'Thread', 'Investigate', 'correlation', 'Review one investigation thread and its stitches.', 'ThreadWorkspace', true), menu: false },
  operator('/observe', 'Overview', 'Observe', 'activity', 'Review service activity, latency, and errors.', 'MetricCardGroup', true),
  operator('/observe/services', 'Services', 'Observe', 'service-map', 'Inspect service health and dependencies.', 'TopologyGraph', true),
  operator('/observe/errors', 'Errors', 'Observe', 'errors', 'Explore grouped telemetry errors.', 'ErrorExplorer', true),
  operator('/observe/resources', 'Resources', 'Observe', 'database', 'Browse databases, servers, and other resources sending telemetry.', 'InfrastructureWorkspace', true),
  ...infrastructureRoutes.map(({ href, label, icon, description }) =>
    ({ ...operator(href, label, 'Infrastructure', icon, description, 'InfrastructureWorkspace', true), menu: false })),
  operator('/observe/traces', 'Traces', 'Telemetry', 'traces', 'Find distributed traces and inspect their spans.', 'TracesExplorer', true),
  { ...operator('/observe/traces/[traceId]', 'Trace', 'Telemetry', 'traces', 'Inspect the spans and timing of one distributed trace.', 'TraceWaterfall', true), menu: false },
  operator('/observe/logs', 'Logs', 'Telemetry', 'logs', 'Search and refresh logs in the selected scope.', 'LogsExplorer', true),
  { ...operator('/observe/logs/[recordId]', 'Log', 'Telemetry', 'logs', 'Inspect one captured log record.', 'InlineDetails', true), menu: false },
  operator('/observe/metrics', 'Metrics', 'Telemetry', 'metrics', 'Query metric series and histograms.', 'MetricExplorer', true),
  { ...operator('/observe/metrics/chart-builder', 'Chart Builder', 'Telemetry', 'metrics', 'Build and preview metric charts in the selected time range and scope.', 'MetricChartBuilder', true), menu: false, timeRange: false },
  { ...operator('/observe/metrics/[name]', 'Metric', 'Telemetry', 'metrics', 'Inspect one metric and its recorded values.', 'MetricExplorer', true), menu: false },
  operator('/events', 'Events', 'Telemetry', 'events', 'Explore telemetry events and entity history.', 'EventsExplorer', true),
  { ...operator('/observe/events/[id]', 'Event', 'Telemetry', 'events', 'Inspect one captured event.', 'InlineDetails', true), menu: false },
  operator('/rum/overview', 'Overview', 'Experience', 'globe', 'Review real-user experience and browser performance.', 'WebVitalsOverview', true),
  operator('/rum', 'Vitals', 'Experience', 'web-vitals', 'Review real-user experience and Web Vitals.', 'WebVitalsOverview', true),
  operator('/rum/sessions', 'Sessions', 'Experience', 'session', 'Find recorded sessions and inspect replay.', 'SessionsExplorer', true),
  operator('/rum/pages', 'Pages', 'Experience', 'browser', 'Explore recorded page visits and performance.', 'PagesExplorer', true),
  { ...operator('/rum/cbt', 'Cross Browser Test (CBT)', 'Experience', 'browser', 'Review your browser performance test history.', 'TelescopeReport', true), scope: 'none', timeRange: false, menu: false },
  { ...operator('/rum/cbt/compare', 'Compare CBT runs', 'Experience', 'browser', 'Compare two saved browser tests.', 'TelescopeReport', true), scope: 'none', timeRange: false, menu: false },
  { ...operator('/rum/cbt/[id]', 'Cross Browser Test (CBT) result', 'Experience', 'browser', 'Inspect your saved browser performance test.', 'TelescopeReport', true), scope: 'none', timeRange: false, menu: false },
  { ...operator('/rum/session/[id]', 'Session', 'Experience', 'session', 'Inspect a captured session and replay.', 'SessionPlayer', true), menu: false },
  { ...operator('/rum/page/[id]', 'Page', 'Experience', 'browser', 'Inspect a recorded page and its captured network activity.', 'HarWaterfall', true), menu: false },
  { ...operator('/rum/journeys', 'Journeys', 'Experience', 'filter', 'Explore conversion paths through recorded routes and events.', undefined, true), menu: false },
  platform('/platform', 'Overview', 'Platform', 'layers', 'Review organization platform activity and capacity.'),
  platform('/platform/ingest', 'Ingest rules', 'Platform', 'ingest', 'Configure telemetry ingest rules.', 'platform-reader'),
  platform('/platform/fanout', 'Fan-out', 'Platform', 'network', 'Configure telemetry forwarding destinations.'),
  platform('/platform/projects', 'Projects', 'Services', 'folder', 'Organize services into projects.', 'platform-reader'),
  platform('/platform/services', 'Catalog', 'Services', 'service', 'Manage the organization service catalog.', 'platform-reader'),
  platform('/platform/members', 'Members', 'Configuration', 'users', 'Manage organization members and invitations.'),
  platform('/platform/keys', 'Keys', 'Configuration', 'lock', 'Manage ingest, RUM, and API keys in one place.'),
  platform('/platform/billing', 'Billing', 'Configuration', 'file', 'Manage organization billing and subscription.'),
  platform('/platform/audit', 'Audit log', 'Configuration', 'logs', 'Review organization audit activity.'),
  platform('/platform/storage', 'Storage', 'Configuration', 'database', 'Review retention and storage usage.'),
  system('/system/organizations', 'Organizations', 'users', 'Manage organizations across the system.'),
  system('/system/organizations/[id]', 'Organization', 'users', 'Inspect an organization.', false),
  system('/system/organizations/[id]/keys', 'Organization keys', 'lock', 'Manage keys for an organization.', false),
  system('/system/organizations/[id]/billing', 'Organization billing', 'file', 'Manage billing for an organization.', false),
  system('/system/pricing', 'Pricing plans', 'attributes', 'Manage system pricing plans.'),
  system('/system/users', 'Users', 'user', 'Manage system users.'),
  system('/system/audit', 'Audit export', 'download', 'Review and export system audit activity.'),
  system('/system/funnel', 'Launch funnel', 'filter', 'Review onboarding and launch progress.'),
  system('/system/services', 'Services', 'service-map', 'Review system service status.'),
  system('/system/update', 'Update', 'refresh', 'Manage system updates.'),
  ...[
    ['/blog', 'Blog', true], ['/blog/new', 'New post', false],
    ['/blog/preview', 'Blog preview', false], ['/blog/[id]/edit', 'Edit post', false], ['/blog/[id]/preview', 'Post preview', false],
  ].map(([href, label, menu]) => ({ href, label, menu, group: 'Blog', area: 'system', icon: 'edit', scope: 'none', access: 'blog-editor', description: 'Manage and preview blog content.', implemented:true }) as AppRoute),
  { href: '/settings', label: 'Profile', group: 'Account', area: 'account', icon: 'user', scope: 'none', access: 'session', description: 'Manage your profile, preferences, and personal API key.', implemented: true },
  { href: '/onboarding', label: 'Get connected', group: 'Account', area: 'account', icon: 'ingest', scope: 'none', access: 'session', description: 'Connect your exporter and check for incoming telemetry.', implemented: true },
  { href: '/tenants', label: 'Workspaces', group: 'Account', area: 'account', icon: 'users', scope: 'none', access: 'session', description: 'Choose Personal or an organization workspace.', implemented: true },
  ...[
    ['/signup', 'Create an account'], ['/login', 'Sign in'], ['/logout', 'Sign out'], ['/forgot-password', 'Forgot password'],
    ['/reset-password', 'Reset password'], ['/verify', 'Verify email'], ['/accept-invite', 'Accept invitation'],
  ].map(([href, label]) => ({ href, label, group: 'Account', area: 'auth', icon: 'user', scope: 'none', access: href === '/logout' ? 'session' : 'public', description: label, menu: false, implemented: true }) as AppRoute),
];

const cleanPath = (path: string) => path.replace(/\/+$/, '') || '/';
export const systemHomeHref = () => appRoutes.find(route => route.area === 'system' && route.access === 'system-admin' && route.menu !== false)?.href ?? '/tenants';
export function matchAppRoute(pathname: string): AppRoute | undefined {
  const path = cleanPath(pathname);
  // Static routes win over parameter routes such as /blog/[id]/edit.
  return appRoutes.find(route => route.href === path) ?? appRoutes.find(route => {
    const expected = route.href.split('/'), actual = path.split('/');
    return expected.length === actual.length && expected.every((part, index) =>
      /^\[\w+\]$/.test(part) ? !!actual[index] : part === actual[index]);
  });
}

export function canonicalRoute(url: URL): string | undefined {
  const aliases: Record<string, { href: string; type?: string }> = {
    '/infrastructure/resources': { href: '/observe/resources' },
    '/rum/funnels': { href: '/rum/journeys' },
    '/platform/rum': { href: '/platform/keys', type: 'rum' },
    '/platform/api-keys': { href: '/platform/keys', type: 'api' },
  };
  const path = cleanPath(url.pathname);
  // Legacy event links included capture time as a query parameter.
  const event = /^\/events\/(event-[a-f0-9]{16}-\d+)$/.exec(path);
  if (event) {
    const at = Date.parse(url.searchParams.get('at') ?? '');
    const id = Number.isFinite(at) && at >= 0 ? `event-${event[1].split('-')[1]}-${at}` : event[1];
    return `/observe/events/${id}`;
  }
  const route = matchAppRoute(path);
  if (path === '/cbt/results/compare' || path === '/rum/cbt/compare') return undefined;
  const detail = route?.menu === false && route.href.includes('[') && /^\/(?:observe|rum|investigate|system)\/[^/]+\/[^/]+$/.test(path);
  const telescopeReport = route?.href === '/rum/cbt/[id]' || /^\/cbt\/results\/[^/]+$/.test(path);
  if ((detail || telescopeReport || /^\/blog\/[^/]+\/(?:edit|preview)$/.test(path)) && url.search) {
    // Keep detail presentation choices while discarding unrelated discovery scope.
    const query = new URLSearchParams();
    if (route?.href === '/observe/logs/[recordId]' && url.searchParams.get('surrounding') === '1') query.set('surrounding', '1');
    if (telescopeReport) {
      for (const key of ['tab', 'step']) {
        const value = url.searchParams.get(key);
        if (value && /^[a-zA-Z0-9_-]{1,80}$/.test(value)) query.set(key, value);
      }
      if (path.startsWith('/cbt/results/') && url.searchParams.getAll('view').length === 1
        && url.searchParams.get('view') === 'owner') query.set('view', 'owner');
      for (const workspace of url.searchParams.getAll('workspace')) query.append('workspace', workspace);
      const preview = url.searchParams.get('_state');
      if (preview === 'empty' || preview === 'error') query.set('_state', preview);
    }
    if (route?.href === '/investigate/threads/[id]') {
      for (const [key, value] of url.searchParams) {
        if (key === 'include_hidden' || key === 'view_user_id') query.append(key, value);
      }
    }
    const view = query.size ? `?${query}` : '';
    if (url.search !== view) return path + view;
  }
  if (url.searchParams.has('returnTo')) {
    const query = new URLSearchParams(url.searchParams);
    query.delete('returnTo');
    return `${path}${query.size ? `?${query}` : ''}`;
  }
  const alias = aliases[path];
  if (!alias) return;
  const params = new URLSearchParams(url.searchParams);
  if (alias.type) params.set('type', alias.type);
  return `${alias.href}${params.size ? `?${params}` : ''}`;
}
