import { ctxOf } from '@/server/context';
import { authed, idParam, json } from '@/server/http';
import { confirmMemory } from '@/server/services/memory';

export const POST = authed(async (user, _req, params) => {
  await confirmMemory(ctxOf(user), idParam(params));
  return json({ ok: true });
});
