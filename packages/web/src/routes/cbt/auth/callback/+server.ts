import { env } from '$env/dynamic/private';
import { error } from '@sveltejs/kit';
import { runLocationEnabled } from '../../../../lib/server/local-controller.ts';
import { finishRunLocationSignIn } from '../../../../lib/server/sign-in.ts';
import type { RequestHandler } from './$types.ts';

export const GET: RequestHandler = event => {
  if (!runLocationEnabled(env)) error(404, 'Page not found at this run location.');
  return finishRunLocationSignIn(event, env.CORRIDORA_API_URL || 'http://127.0.0.1:3001');
};

export const HEAD: RequestHandler = () => new Response(null, { status: 405, headers: { allow: 'GET' } });
