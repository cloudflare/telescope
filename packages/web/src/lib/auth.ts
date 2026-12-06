const AUTH_PAGES = new Set([
  'login', 'signup', 'logout', 'verify', 'accept-invite', 'forgot-password', 'reset-password', 'auth-api',
]);

/** Keeps authentication callbacks inside Telescope and away from auth loops. */
export function safeTelescopeRedirect(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(value)) return '/cbt';
  try {
    const url = new URL(value, 'https://local.invalid');
    const path = decodeURIComponent(url.pathname);
    if (url.origin !== 'https://local.invalid' || /[%\\\u0000-\u0020\u007f]/.test(path)
      || (path !== '/cbt' && !path.startsWith('/cbt/'))
      || AUTH_PAGES.has(path.split('/')[2] ?? '')) return '/cbt';
    return url.pathname + url.search + url.hash;
  } catch { return '/cbt'; }
}

/** Builds a Corridora account page URL while retaining the Telescope destination. */
export function telescopeAuthHref(mode: string, returnTo: string): string {
  return `/cbt/${mode}?redirect=${encodeURIComponent(safeTelescopeRedirect(returnTo))}`;
}

/** Identifies Telescope account pages, excluding the public workspace pages. */
export function isTelescopeAuthPage(path: string): boolean {
  return AUTH_PAGES.has(path.replace(/\/__data\.json$/, '').split('/')[2] ?? '');
}

/** Account pages require a verified session; browser-local results stay available anonymously. */
export function isProtectedTelescopePath(path: string): boolean {
  try {
    const normalized = decodeURIComponent(path).replace(/\/__data\.json$/, '');
    return /^\/cbt\/(?:profile|keys)(?:\/|$)/.test(normalized);
  } catch { return false; }
}

/** Preserves email tokens and the saved destination on Corridora's root links. */
export function telescopeEmailCallbackHref(mode: string, source: URL, savedReturnTo?: string): string {
  const target = new URL(telescopeAuthHref(mode, source.searchParams.get('redirect') || savedReturnTo || '/cbt'), source);
  for (const [key, value] of source.searchParams) if (key !== 'redirect') target.searchParams.append(key, value);
  return target.pathname + target.search;
}
