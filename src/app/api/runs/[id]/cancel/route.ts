import { cancelRun } from '@/server/agents/runtime';
import { ctxOf } from '@/server/context';
import { authed, idParam, json } from '@/server/http';

export const POST = authed(async (user, _req, params) => {
  await cancelRun(ctxOf(user), idParam(params));
  return json({ ok: true });
});
