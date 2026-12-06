import { timingSafeEqual } from 'node:crypto';

export const LOCATION_PROXY_TOKEN_HEADER = 'x-corridora-telescope-proxy-token';

/** @param {unknown} value */
export function isLocationProxyToken(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{32,256}$/.test(value);
}

/** @param {unknown} candidate @param {unknown} configured */
export function isTrustedLocationProxy(candidate, configured) {
  if (typeof candidate !== 'string' || typeof configured !== 'string' || !isLocationProxyToken(configured)
    || candidate.length !== configured.length || !isLocationProxyToken(candidate)) return false;
  return timingSafeEqual(Buffer.from(candidate), Buffer.from(configured));
}
