import 'server-only';
import { and, eq, gt } from 'drizzle-orm';
import { generateVAPIDKeys, sendNotification, WebPushError } from 'web-push';
import { z } from 'zod';
import { NOTICES, wants, type Notice } from '@/domain/preferences';
import type { User } from '../auth';
import { decrypt, encrypt } from '../crypto';
import { db, t } from '../db';
import { env } from '../env';
import { AppError } from '../errors';

/**
 * Servicios de avisos de los navegadores. El servidor escribe a la dirección que le da el cliente:
 * sin esta lista, una cuenta podría hacerle llamar a cualquier sitio, también de la red interna.
 */
const SERVICES = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];
const isService = (s: string) => { try { const u = new URL(s); return u.protocol === 'https:' && !u.port && !u.username && SERVICES.some((r) => r.test(u.hostname)); } catch { return false; } };

export const subscriptionSchema = z.strictObject({
  endpoint: z.string().max(1000).refine(isService, 'El navegador usa un servicio de avisos que KIRIKI no reconoce.'),
  keys: z.strictObject({ p256dh: z.string().min(80).max(100), auth: z.string().min(20).max(30) }),
});
type Subscription = z.infer<typeof subscriptionSchema>;
interface Vapid { publicKey: string; privateKey: string }

/** Las claves se crean la primera vez que hacen falta y se guardan cifradas. */
async function vapid(): Promise<Vapid> {
  const read = async () => (await db.select().from(t.serverSettings).where(eq(t.serverSettings.key, 'vapid')))[0];
  let row = await read();
  if (!row) {
    await db.insert(t.serverSettings).values({ key: 'vapid', value: encrypt(JSON.stringify(generateVAPIDKeys()), 'server:vapid') }).onConflictDoNothing();
    row = await read();
  }
  return JSON.parse(decrypt(row!.value, 'server:vapid')) as Vapid;
}
export const publicKey = async (): Promise<string> => (await vapid()).publicKey;

export async function subscribe(user: User, input: Subscription): Promise<void> {
  if (!user.sessionId) throw new AppError(401, 'Tu sesión ha caducado. Vuelve a entrar.');
  const payload = encrypt(JSON.stringify(input), `push:${user.sessionId}`);
  await db.insert(t.pushSubscriptions).values({ userId: user.ownerId, sessionId: user.sessionId, payload })
    .onConflictDoUpdate({ target: t.pushSubscriptions.sessionId, set: { payload, createdAt: new Date() } });
}
export async function unsubscribe(user: User): Promise<void> {
  await db.delete(t.pushSubscriptions).where(eq(t.pushSubscriptions.sessionId, user.sessionId));
}
export async function isSubscribed(user: User): Promise<boolean> {
  return (await db.select({ id: t.pushSubscriptions.id }).from(t.pushSubscriptions).where(eq(t.pushSubscriptions.sessionId, user.sessionId))).length > 0;
}

async function send(rows: { id: string; sessionId: string; payload: string }[], message: { title: string; body: string; url: string; tag: string }): Promise<number> {
  if (!rows.length) return 0;
  const keys = await vapid();
  const sent = await Promise.all(rows.map(async (r) => {
    try {
      const sub = JSON.parse(decrypt(r.payload, `push:${r.sessionId}`)) as Subscription;
      await sendNotification(sub, JSON.stringify(message), { TTL: 12 * 3600, urgency: 'high', topic: message.tag, timeout: 10_000, vapidDetails: { subject: env().KIRIKI_PUSH_CONTACT || 'mailto:kiriki@example.com', ...keys } });
      return 1;
    } catch (e) {
      // El navegador ha retirado el permiso o se ha desinstalado la aplicación.
      if (e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410)) await db.delete(t.pushSubscriptions).where(eq(t.pushSubscriptions.id, r.id));
      else console.error('[avisos]', e instanceof WebPushError ? `El servicio ha contestado ${e.statusCode}.` : e instanceof Error ? e.message : e);
      return 0;
    }
  }));
  return sent.reduce<number>((a, b) => a + b, 0);
}
const active = (userId: string) => db.select({ id: t.pushSubscriptions.id, sessionId: t.pushSubscriptions.sessionId, payload: t.pushSubscriptions.payload, preferences: t.users.preferences })
  .from(t.pushSubscriptions).innerJoin(t.sessions, eq(t.sessions.id, t.pushSubscriptions.sessionId)).innerJoin(t.users, eq(t.users.id, t.pushSubscriptions.userId))
  .where(and(eq(t.pushSubscriptions.userId, userId), gt(t.sessions.expiresAt, new Date())));

/** Avisa a los dispositivos del usuario. Un fallo aquí nunca estropea el trabajo que lo ha provocado. */
export async function notify(userId: string, kind: Notice, url: string = NOTICES[kind].url): Promise<number> {
  try {
    const rows = (await active(userId)).filter((r) => wants(r.preferences, kind));
    return await send(rows, { title: NOTICES[kind].title, body: NOTICES[kind].body, url, tag: kind });
  } catch (e) {
    console.error('[avisos]', e instanceof Error ? e.message : e);
    return 0;
  }
}
/** Aviso de prueba, solo a este dispositivo. */
export async function notifyTest(user: User): Promise<void> {
  const rows = (await active(user.ownerId)).filter((r) => r.sessionId === user.sessionId);
  if (!rows.length) throw new AppError(409, 'Este dispositivo no tiene los avisos activados.');
  if (!(await send(rows, { title: 'Avisos activados', body: 'Así llegarán los de KIRIKI OS.', url: '/configuracion?vista=movil', tag: 'prueba' }))) throw new AppError(502, 'El servicio de avisos no ha aceptado el envío. Desactívalos y vuelve a activarlos.');
}
