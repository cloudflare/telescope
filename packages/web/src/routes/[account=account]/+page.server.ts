import { redirect } from '@sveltejs/kit';
import { telescopeEmailCallbackHref } from '../../lib/auth.ts';
import { RETURN_COOKIE } from '../../lib/server/auth.ts';
import type { PageServerLoad } from './$types.ts';

/** Routes Corridora email links into the same Telescope account flow. */
export const load: PageServerLoad = ({ params, url, cookies }) => {
  redirect(303, telescopeEmailCallbackHref(params.account, url, cookies.get(RETURN_COOKIE)));
};
