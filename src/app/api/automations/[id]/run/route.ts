import { ctxOf } from '@/server/context';
import { authed, idParam, json } from '@/server/http';
import { runNow } from '@/server/services/automations';

export const POST = authed(async (user, _req, params) => json(await runNow(ctxOf(user), idParam(params))));
