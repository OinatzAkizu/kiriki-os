import { providerSchema, saveProvider } from '@/server/ai';
import { ctxOf } from '@/server/context';
import { authed, json } from '@/server/http';

export const POST = authed(async (user, req) => json({ id: await saveProvider(ctxOf(user), providerSchema.parse(await req.json())) }, 201));
