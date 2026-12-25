import { json, owned } from '@/server/http';
import { notifyTest, publicKey, subscribe, subscriptionSchema, unsubscribe } from '@/server/services/push';

export const dynamic = 'force-dynamic';
export const GET = owned(async () => json({ key: await publicKey() }));
export const PUT = owned(async (user, req) => { await subscribe(user, subscriptionSchema.parse(await req.json())); return json({ ok: true }); });
export const DELETE = owned(async (user) => { await unsubscribe(user); return json({ ok: true }); });
/** Envía un aviso de prueba a este dispositivo. */
export const POST = owned(async (user) => { await notifyTest(user); return json({ ok: true }); });
