import { z } from 'zod';
import { decideApproval } from '@/server/agents/runtime';
import { ctxOf } from '@/server/context';
import { authed, idParam, json } from '@/server/http';

export const POST = authed(async (user, req, params) => {
  const { approve } = z.strictObject({ approve: z.boolean() }).parse(await req.json());
  return json({ runId: await decideApproval(ctxOf(user), idParam(params), approve) });
});
