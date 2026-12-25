import { providerSchema, saveProvider } from '@/server/ai';
import { ctxOf } from '@/server/context';
import { owned, json } from '@/server/http';

export const POST = owned(async (user, req) => json({ id: await saveProvider(ctxOf(user), providerSchema.parse(await req.json())) }, 201));
