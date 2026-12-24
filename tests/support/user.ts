import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, t } from '@/server/db';
import { USER, type Ctx } from '@/server/services/activity';

export async function newUser(tz = 'Europe/Madrid'): Promise<Ctx> {
  const [u] = await db.insert(t.users).values({ email: `${randomUUID()}@prueba.test`, name: 'Prueba', passwordHash: 'x', timezone: tz }).returning({ id: t.users.id });
  return { userId: u!.id, tz, currency: 'EUR', actor: USER };
}
export async function until<T>(read: () => Promise<T | null | undefined | false>, ms = 10_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await read();
    if (v) return v;
    if (Date.now() > end) throw new Error('Tiempo agotado esperando el resultado.');
    await new Promise((r) => setTimeout(r, 40));
  }
}
export const runIn = (id: string, status: string) => until(async () => { const r = await db.query.runs.findFirst({ where: eq(t.runs.id, id) }); return r?.status === status && r; });
