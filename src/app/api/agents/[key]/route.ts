import { z } from 'zod';
import { isAgentKey } from '@/domain/modules';
import { saveAgent } from '@/server/agents/registry';
import { ctxOf } from '@/server/context';
import { notFound } from '@/server/errors';
import { authed, json } from '@/server/http';

const schema = z.strictObject({
  enabled: z.boolean().optional(),
  instructions: z.string().trim().max(4000, 'Máximo 4000 caracteres.').nullable().optional(),
  providerId: z.uuid().nullable().optional(),
  permissions: z.record(z.string(), z.enum(['allow', 'ask', 'deny'])).optional(),
});

export const PATCH = authed(async (user, req, { key = '' }) => {
  if (!isAgentKey(key)) throw notFound('Ese agente');
  await saveAgent(ctxOf(user), key, schema.parse(await req.json()));
  return json({ ok: true });
});
