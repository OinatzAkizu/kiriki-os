import { z } from 'zod';
import { discoverModels, providerSchema } from '@/server/ai';
import { authed, json } from '@/server/http';

const schema = providerSchema.pick({ kind: true, baseUrl: true, apiKey: true }).extend({ providerId: z.uuid().optional() });
export const POST = authed(async (user, req) => json({ models: await discoverModels(user.id, schema.parse(await req.json())) }));
