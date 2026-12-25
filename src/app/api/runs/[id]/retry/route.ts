import { resumeRun } from '@/server/agents/runtime';
import { ctxOf } from '@/server/context';
import { authed, idParam, json } from '@/server/http';

/** Continúa la misma ejecución desde el paso que falló. */
export const POST = authed(async (user, _req, params) => {
  const runId = idParam(params);
  await resumeRun(ctxOf(user), runId);
  return json({ runId });
});
