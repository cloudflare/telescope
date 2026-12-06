import { base } from '$app/paths';
import { env } from '$env/dynamic/private';
import { SESSION_COOKIE } from '../../../../lib/server/auth.ts';
import { relayManagedRun } from '../../../../lib/server/managed-runs.ts';
import type { RequestHandler } from './$types.ts';

const handle: RequestHandler = ({ request, params, cookies }) =>
  relayManagedRun(request, params.path ?? '', env, cookies.get(SESSION_COOKIE), fetch, base);

export const GET = handle;
export const POST = handle;
