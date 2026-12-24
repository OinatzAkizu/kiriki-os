import { ctxOf } from '@/server/context';
import { authed, idParam, json } from '@/server/http';
import { deleteReport } from '@/server/services/reports';

export const DELETE = authed(async (user, _req, params) => {
  await deleteReport(ctxOf(user), idParam(params));
  return json({ ok: true });
});
