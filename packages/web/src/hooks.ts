import { base } from '$app/paths';
import type { Reroute } from '@sveltejs/kit';
import { telescopeRoutePath } from './lib/location-paths.ts';

export const reroute: Reroute = ({ url }) => {
  if (!base || !url.pathname.startsWith(`${base}/`)) return;
  const route = telescopeRoutePath(url.pathname, base);
  if (route.startsWith('/cbt/')) return base + route;
};
