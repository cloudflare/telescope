import { loadProfile, profileActions } from '../../../lib/server/account.ts';
import type { Actions, PageServerLoad } from './$types.ts';

export const load: PageServerLoad = event => loadProfile(event);
export const actions = profileActions satisfies Actions;
