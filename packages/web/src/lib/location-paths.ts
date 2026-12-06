/** Map a public location pathname to the unmounted Telescope route. */
export function telescopeRoutePath(pathname: string, locationBase: string): string {
  if (!locationBase) return pathname;
  if (pathname === locationBase || pathname === `${locationBase}/`) return '/';
  if (!pathname.startsWith(`${locationBase}/`)) return pathname;
  const suffix = pathname.slice(locationBase.length);
  if (suffix.startsWith('/_app/') || suffix === '/favicon.svg') return suffix;
  return `/cbt${suffix}`;
}

export function telescopeLocationHref(path: string, locationBase: string): string {
  return locationBase && path.startsWith('/cbt/') ? locationBase + path.slice('/cbt'.length) : path;
}
