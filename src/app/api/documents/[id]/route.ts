import { ctxOf } from '@/server/context';
import { authed, idParam, json } from '@/server/http';
import { deleteDocument, getDocument, readChunks } from '@/server/services/documents';

export const GET = authed(async (user, _req, params) => {
  const id = idParam(params);
  const doc = await getDocument(user.id, id);
  return json({ ...doc, text: (await readChunks(user.id, id, 0, 40)).map((c) => c.content) });
});
export const DELETE = authed(async (user, _req, params) => {
  await deleteDocument(ctxOf(user), idParam(params));
  return json({ ok: true });
});
