import { ctxOf } from '@/server/context';
import { authed, idParam, json } from '@/server/http';
import { retryRun } from '@/server/services/conversations';

export const POST = authed(async (user, _req, params) => json(await retryRun(ctxOf(user), idParam(params))));
