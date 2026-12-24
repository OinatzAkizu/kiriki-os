import 'server-only';
import { eq } from 'drizzle-orm';
import type { User } from './auth';
import { db, t } from './db';
import { notFound } from './errors';
import { USER, type Actor, type Ctx } from './services/activity';

export const ctxOf = (u: User, actor: Actor = USER): Ctx => ({ userId: u.id, tz: u.timezone, currency: u.currency, actor });

/** Contexto fuera de una petición web (tareas programadas, ejecución de agentes). */
export async function ctxFor(userId: string, actor: Actor): Promise<Ctx> {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { timezone: true, currency: true } });
  if (!u) throw notFound('El usuario');
  return { userId, tz: u.timezone, currency: u.currency, actor };
}
