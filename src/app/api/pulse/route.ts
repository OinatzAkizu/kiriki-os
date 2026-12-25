import { authed, json } from '@/server/http';
import { pulse } from '@/server/services/devices';

export const dynamic = 'force-dynamic';
export const GET = authed(async (user) => json(await pulse(user)));
