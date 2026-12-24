import { deleteProvider, providerSchema, saveProvider } from '@/server/ai';
import { ctxOf } from '@/server/context';
import { authed, idParam, json } from '@/server/http';

export const PUT = authed(async (user, req, params) => json({ id: await saveProvider(ctxOf(user), providerSchema.parse(await req.json()), idParam(params)) }));
export const DELETE = authed(async (user, _req, params) => {
  await deleteProvider(ctxOf(user), idParam(params));
  return json({ ok: true });
});
