/** Removed product URLs must not enter generic page fallbacks or sign-in redirects. */
export function isRetiredTelescopePath(pathname: string): boolean {
  try { pathname = decodeURIComponent(pathname); } catch { return false; }
  return /^\/(?:web\/api\/v1\/(?:auth\/)?|api\/|auth\/|rum\/|experience\/|preview\/|product\/|docs\/|docs-files\/public\/)?telescope(?:\/|$)/.test(pathname);
}
