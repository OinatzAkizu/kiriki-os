import { checkProvider } from '@/server/ai';
import { authed, idParam, json } from '@/server/http';

export const POST = authed(async (user, _req, params) => json(await checkProvider(user.id, idParam(params))));
