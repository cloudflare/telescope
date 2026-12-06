import { env } from '$env/dynamic/private';
import { proxyHistory } from '../../../../lib/server/history.ts';
import type { RequestHandler } from './$types.ts';

const handle: RequestHandler = ({ request, params, locals, fetch }) => proxyHistory(request, params.path ?? '',
  env.CORRIDORA_API_URL || 'http://127.0.0.1:3001', locals.session?.user.id ?? null, locals.session?.demo_mode === true, fetch);
export const GET = handle;
export const HEAD = handle;
export const POST = handle;
