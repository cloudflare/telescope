import { redirect } from '@sveltejs/kit';

/** Opens the Telescope workspace when the app root is requested. */
export const load = (): never => redirect(307, '/cbt');
