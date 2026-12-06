import { loadApiKeys, apiKeyActions } from '../../../lib/server/account.ts';
import type { Actions, PageServerLoad } from './$types.ts';

export const load: PageServerLoad = event => loadApiKeys(event);
export const actions = apiKeyActions satisfies Actions;
