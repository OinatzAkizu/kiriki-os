import 'server-only';
import { and, desc, eq, gt, lt, ne, sql } from 'drizzle-orm';
import { deviceName } from '@/domain/access';
import type { User } from '../auth';
import { sha256 } from '../crypto';
import { db, t } from '../db';
import { notFound } from '../errors';
import { buildId } from '../version';
import { logActivity, USER } from './activity';

export async function listDevices(user: User) {
  const rows = await db.select({ ref: t.sessions.ref, id: t.sessions.id, userAgent: t.sessions.userAgent, createdAt: t.sessions.createdAt, lastSeenAt: t.sessions.lastSeenAt, push: t.pushSubscriptions.id })
    .from(t.sessions).leftJoin(t.pushSubscriptions, eq(t.pushSubscriptions.sessionId, t.sessions.id))
    .where(and(eq(t.sessions.userId, user.ownerId), gt(t.sessions.expiresAt, new Date()))).orderBy(desc(t.sessions.lastSeenAt));
  return rows.map(({ id, userAgent, push, ...r }) => ({ ...r, ...deviceName(userAgent), notices: push !== null, current: id === user.sessionId }));
}
/** Cierra la sesión de otro dispositivo, o todas las demás. */
export async function closeDevice(user: User, ref: string | null): Promise<number> {
  const mine = and(eq(t.sessions.userId, user.ownerId), ne(t.sessions.id, user.sessionId), ref ? eq(t.sessions.ref, ref) : undefined);
  const gone = await db.delete(t.sessions).where(mine).returning({ id: t.sessions.id });
  if (ref && !gone.length) throw notFound('Esa sesión');
  if (gone.length) await logActivity({ userId: user.ownerId, actor: USER }, { action: 'delete', entity: 'settings', summary: ref ? 'Sesión cerrada en otro dispositivo' : 'Sesiones cerradas en los demás dispositivos' });
  return gone.length;
}

/**
 * Pulso de la aplicación: una consulta corta que dice si algo ha cambiado desde la última vez, venga del dispositivo que venga.
 * Solo devuelve una huella, nunca los datos.
 */
export async function pulse(user: User): Promise<{ build: string; mark: string }> {
  const id = user.id;
  const [row] = await db.execute<{ m: string }>(sql`select concat_ws('|',
    (select count(*) || ':' || coalesce(max(created_at)::text, '') from activity where user_id = ${id}),
    (select string_agg(id || status, ',' order by created_at desc) from (select id, status, created_at from runs where user_id = ${id} and parent_run_id is null order by created_at desc limit 20) r),
    (select count(*) || ':' || coalesce(max(decided_at)::text, '') || ':' || count(*) filter (where status = 'pending') from approvals where user_id = ${id}),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from conversations where user_id = ${id}),
    (select count(*) || ':' || count(read_at) from reports where user_id = ${id}),
    (select count(*) || ':' || coalesce(max(date)::text, '') from habit_logs where user_id = ${id}),
    (select count(*) from alert_dismissals where user_id = ${id}),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from documents where user_id = ${id}),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from memories where user_id = ${id}),
    (select md5(preferences::text || name || timezone || currency) from users where id = ${id})) as m`);
  const minute = new Date(Date.now() - 60_000);
  await db.update(t.sessions).set({ lastSeenAt: new Date() }).where(and(eq(t.sessions.id, user.sessionId), lt(t.sessions.lastSeenAt, minute)));
  return { build: buildId(), mark: sha256(row!.m).slice(0, 16) };
}
