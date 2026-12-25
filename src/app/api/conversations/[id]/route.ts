import { z } from 'zod';
import { ctxOf } from '@/server/context';
import { authed, idParam, json } from '@/server/http';
import { deleteConversation, loadConversation, renameConversation } from '@/server/services/conversations';

export const GET = authed(async (user, req, params) => {
  const q = z.object({ before: z.uuid().optional(), limit: z.coerce.number().int().min(1).max(100).optional() }).parse(Object.fromEntries(new URL(req.url).searchParams));
  return json(await loadConversation(user.id, idParam(params), q));
});
export const PATCH = authed(async (user, req, params) => {
  const { title } = z.strictObject({ title: z.string().trim().min(1, 'Escribe un título.').max(120) }).parse(await req.json());
  await renameConversation(ctxOf(user), idParam(params), title);
  return json({ ok: true });
});
export const DELETE = authed(async (user, _req, params) => {
  await deleteConversation(ctxOf(user), idParam(params));
  return json({ ok: true });
});
