import { authed, json } from '@/server/http';
import { quickData } from '@/server/services/quick';

export const dynamic = 'force-dynamic';
export const GET = authed(async (user) => json(await quickData(user.id)));
