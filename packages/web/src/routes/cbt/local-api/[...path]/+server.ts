import { env } from '$env/dynamic/private';
import { proxyLocalController } from '../../../../lib/server/local-controller.ts';
import type { RequestHandler } from './$types.ts';

const handle: RequestHandler = ({ request, params, locals }) =>
  proxyLocalController(request, params.path ?? '', env, Boolean(locals.session));

export const GET = handle;
export const HEAD = handle;
export const POST = handle;
