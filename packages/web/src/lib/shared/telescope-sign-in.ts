export const TELESCOPE_AUTH_CONTINUE_PATH = '/cbt/auth/continue';
export const TELESCOPE_AUTH_CALLBACK_PATH = '/cbt/auth/callback';

/** Canonical unpadded base64url for 32 bytes. */
export function isTelescopeSignInToken(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(value);
}

export function telescopeSignInOrigin(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 261) return null;
  const origin = URL.parse(value);
  return origin?.protocol === 'https:' && origin.origin === value ? value : null;
}

/** A handoff can return only to the selected location's test form or progress. */
export function telescopeSignInReturnPath(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 1_024 || /[\\#\u0000-\u0020\u007f]/.test(value)) return null;
  const path = value.split('?', 1)[0];
  return /^(?:\/cbt\/run|\/cbt\/runs\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.test(path)
    ? value : null;
}
