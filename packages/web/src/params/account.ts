/** Supports account links emitted by Corridora's existing mail service. */
export function match(value: string): boolean {
  return ['login', 'signup', 'verify', 'accept-invite', 'forgot-password', 'reset-password', 'logout'].includes(value);
}
