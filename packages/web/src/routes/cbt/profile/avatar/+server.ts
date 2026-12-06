import { profileAvatar } from '../../../../lib/server/account.ts';
import type { RequestHandler } from './$types.ts';
export const GET: RequestHandler = profileAvatar;
