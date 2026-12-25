import { z } from 'zod';
import { ctxOf } from '@/server/context';
import { authed, json } from '@/server/http';
import { runDirect, sendMessage } from '@/server/services/conversations';

const schema = z.union([
  z.strictObject({ text: z.string().trim().min(1, 'Escribe algo.').max(12_000, 'El mensaje es demasiado largo.'), agentKey: z.string(), conversationId: z.uuid().optional(), attachments: z.array(z.uuid()).max(10).optional(), requestId: z.uuid().optional() }),
  z.strictObject({ tool: z.string(), input: z.record(z.string(), z.unknown()).default({}), agentKey: z.string(), conversationId: z.uuid().optional(), requestId: z.uuid().optional() }),
]);

export const POST = authed(async (user, req) => {
  const body = schema.parse(await req.json());
  return json('tool' in body ? await runDirect(ctxOf(user), body) : await sendMessage(ctxOf(user), body), 201);
});
