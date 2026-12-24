import { ctxOf } from '@/server/context';
import { authed, json } from '@/server/http';
import { loadDemo, removeDemo } from '@/server/services/demo';

export const POST = authed(async (user) => {
  await loadDemo(ctxOf(user));
  return json({ ok: true }, 201);
});
export const DELETE = authed(async (user) => json(await removeDemo(ctxOf(user))));
