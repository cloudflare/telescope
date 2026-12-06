type TelescopeAuthOperation =
  | 'login'
  | 'logout'
  | 'preview-signup'
  | 'verify-email'
  | 'forgot-password'
  | 'reset-password'
  | 'invite'
  | 'accept-invite';

const messages: Record<string, string> = {
  invalid_credentials: 'Invalid username or password.',
  invalid_token: 'This link is invalid or has expired.',
  token_expired: 'This link has expired. Request a new link.',
  invite_expired: 'This invitation has expired. Request a new setup link.',
  invite_pending: 'Open the setup link in your email before signing in.',
  email_not_verified: 'Open the verification link in your email before signing in.',
  password_too_short: 'Use at least eight characters.',
  signup_disabled: 'Registration is temporarily unavailable. Please try again later.',
  signup_unavailable: 'Registration is temporarily unavailable. Please try again later.',
  signup_email_failed: 'We could not send the setup email. Please try again.',
  turnstile_not_configured: 'Registration is temporarily unavailable. Please try again later.',
  turnstile_required: 'Complete the security check before creating an account.',
  turnstile_failed: 'The security check was not accepted. Complete a new check and try again.',
};

/** Uses Corridora authentication through the Telescope host and retains its return destination. */
export async function requestTelescopeAuth<T = unknown>(
  operation: TelescopeAuthOperation,
  body: Record<string, string>,
  returnTo: string,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(
    `/cbt/auth-api/${operation}?redirect=${encodeURIComponent(returnTo)}`,
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    },
  );
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error('The Corridora account service is unavailable. Please try again later.');
  }
  if (!response.ok) {
    const detail = data && typeof data === 'object' ? data as Record<string, unknown> : {};
    const message = typeof detail.message === 'string' ? detail.message : '';
    const code = typeof detail.error === 'string' ? detail.error : '';
    throw new Error(message || messages[code] || (response.status === 429
      ? 'Too many attempts. Please wait before trying again.'
      : 'Could not complete this request. Please try again.'));
  }
  return data as T;
}
