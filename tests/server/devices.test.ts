import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveProvider } from '@/server/ai';
import type { User } from '@/server/auth';
import { closeDb, db, t } from '@/server/db';
import type { Ctx } from '@/server/services/activity';
import { closeDevice, listDevices, pulse } from '@/server/services/devices';
import { isSubscribed, notify, notifyTest, publicKey, subscribe, subscriptionSchema } from '@/server/services/push';
import { sendMessage } from '@/server/services/conversations';
import { quickData } from '@/server/services/quick';
import { createRecord, updateRecord } from '@/server/services/records';
import { fakeAi } from '../support/fake-ai';
import { newUser, runIn, until } from '../support/user';

// Solo se sustituye el envío: las claves y el cifrado son los reales. No comprueba la entrega en un teléfono.
const send = vi.hoisted(() => vi.fn());
vi.mock('web-push', async (load) => ({ ...(await load<typeof import('web-push')>()), sendNotification: send }));
const { WebPushError } = await import('web-push');
beforeEach(() => { send.mockReset(); send.mockResolvedValue({ statusCode: 201 }); });
afterAll(closeDb);

const SUB = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } };
/** Un dispositivo con la sesión abierta. */
async function device(ctx: Ctx, userAgent = 'Mozilla/5.0 (Linux; Android 15) Chrome/143.0 Mobile'): Promise<User> {
  const id = randomUUID();
  await db.insert(t.sessions).values({ id, userId: ctx.userId, expiresAt: new Date(Date.now() + 3_600_000), userAgent });
  return { id: ctx.userId, ownerId: ctx.userId, email: 'x', name: 'x', timezone: ctx.tz, currency: 'EUR', preferences: {}, demo: false, sessionId: id };
}
const prefs = (ctx: Ctx, preferences: object) => db.update(t.users).set({ preferences }).where(eq(t.users.id, ctx.userId));

describe('sincronización entre dispositivos', () => {
  it('el pulso cambia al apuntar algo desde otro dispositivo y no con lo de otra persona', async () => {
    const [ctx, other] = [await newUser(), await newUser()];
    const [phone, desktop] = [await device(ctx), await device(ctx)];
    const before = (await pulse(desktop)).mark;
    expect((await pulse(desktop)).mark).toBe(before);
    await createRecord(other, 'tasks', { title: 'Ajena' });
    expect((await pulse(desktop)).mark).toBe(before);
    const row = await createRecord(ctx, 'tasks', { title: 'Desde el móvil' });
    const after = (await pulse(desktop)).mark;
    expect(after).not.toBe(before);
    expect((await pulse(phone)).mark).toBe(after);
    await updateRecord(ctx, 'tasks', row.id as string, { status: 'done' });
    expect((await pulse(desktop)).mark).not.toBe(after);
  });
  it('repetir un envío tras un corte no duplica el registro ni enseña el de otra persona', async () => {
    const [ctx, other] = [await newUser(), await newUser()];
    const account = await createRecord(ctx, 'accounts', { name: 'Banco', openingBalance: 100 });
    const id = randomUUID();
    const body = { symbol: 'EURUSD', direction: 'long', openedAt: '2026-01-10T10:00', closedAt: '2026-01-10T11:00', pnl: 25, accountId: account.id };
    const [a, b] = await Promise.all([createRecord(ctx, 'trades', body, undefined, id), createRecord(ctx, 'trades', body, undefined, id)]);
    const c = await createRecord(ctx, 'trades', body, undefined, id);
    expect([a.id, b.id, c.id]).toEqual([id, id, id]);
    expect(await db.select().from(t.trades).where(eq(t.trades.userId, ctx.userId))).toHaveLength(1);
    expect(await db.select().from(t.transactions).where(eq(t.transactions.userId, ctx.userId))).toHaveLength(1);
    await expect(createRecord(other, 'trades', { ...body, accountId: null }, undefined, id)).rejects.toThrow();
  });
  it('el registro rápido propone lo más usado, solo lo propio', async () => {
    const [ctx, other] = [await newUser(), await newUser()];
    const mine = await createRecord(ctx, 'accounts', { name: 'Banco', openingBalance: 0 });
    const theirs = await createRecord(other, 'accounts', { name: 'Ajena', openingBalance: 0 });
    for (const category of ['Comida', 'Ocio', 'Ocio']) await createRecord(ctx, 'transactions', { accountId: mine.id, amount: 5, category });
    await createRecord(other, 'transactions', { accountId: theirs.id, amount: 5, category: 'Secreto' });
    await createRecord(ctx, 'trades', { symbol: 'NAS100', instrument: 'index', openedAt: '2026-01-10T10:00', closedAt: '2026-01-10T11:00', pnl: 1, riskAmount: 50, setup: 'Ruptura' });
    const q = await quickData(ctx.userId);
    expect(q).toMatchObject({ expense: ['Ocio', 'Comida'], income: [], accountId: mine.id, symbols: [{ symbol: 'NAS100', instrument: 'index' }], setups: ['Ruptura'], risk: 50 });
  });
});

describe('sesiones abiertas', () => {
  it('se listan sin su identificador real y se cierran solo las propias', async () => {
    const [ctx, other] = [await newUser(), await newUser()];
    const [me, phone, stranger] = [await device(ctx, 'Windows NT 10.0 Chrome/143'), await device(ctx), await device(other)];
    const list = await listDevices(me);
    expect(list.map((d) => [d.name, d.current]).sort()).toEqual([['Chrome en Android', false], ['Chrome en Windows', true]]);
    expect(JSON.stringify(list)).not.toContain(phone.sessionId);
    const theirs = (await listDevices(stranger))[0]!.ref;
    await expect(closeDevice(me, theirs)).rejects.toThrow();
    await expect(closeDevice(me, list.find((d) => d.current)!.ref)).rejects.toThrow();
    expect(await closeDevice(me, list.find((d) => !d.current)!.ref)).toBe(1);
    await device(ctx); await device(ctx);
    expect(await closeDevice(me, null)).toBe(2);
    expect(await listDevices(me)).toHaveLength(1);
    expect(await listDevices(stranger)).toHaveLength(1);
  });
});

describe('avisos', () => {
  it('solo acepta los servicios de avisos conocidos', () => {
    const ok = (endpoint: string) => subscriptionSchema.safeParse({ ...SUB, endpoint }).success;
    for (const e of [SUB.endpoint, 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://db5p.notify.windows.com/w/?t=1']) expect(ok(e), e).toBe(true);
    for (const e of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://db:5432/', 'https://fcm.googleapis.com.malo.test/x', 'https://fcm.googleapis.com:8443/x', 'https://x@fcm.googleapis.com/x', 'https://malopush.apple.com/x']) expect(ok(e), e).toBe(false);
  });
  it('se guardan cifrados, llegan sin datos y respetan lo elegido', async () => {
    const [ctx, other] = [await newUser(), await newUser()];
    const [phone, stranger] = [await device(ctx), await device(other)];
    await subscribe(phone, SUB); await subscribe(phone, SUB); await subscribe(stranger, SUB);
    const rows = await db.select().from(t.pushSubscriptions).where(eq(t.pushSubscriptions.userId, ctx.userId));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.payload).not.toContain('fcm');
    expect(await notify(ctx.userId, 'approvals')).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
    const [sub, body, options] = send.mock.calls[0]!;
    expect(sub).toEqual(SUB);
    expect(JSON.parse(body as string)).toMatchObject({ url: '/bandeja', tag: 'approvals' });
    expect(options.vapidDetails.publicKey).toBe(await publicKey());
    const [saved] = await db.select().from(t.serverSettings).where(eq(t.serverSettings.key, 'vapid'));
    expect(saved!.value).not.toContain(options.vapidDetails.privateKey);
    await prefs(ctx, { notices: { approvals: false } });
    expect(await notify(ctx.userId, 'approvals')).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('un permiso retirado se borra; otro fallo no, y nunca rompe el trabajo', async () => {
    const ctx = await newUser();
    const phone = await device(ctx);
    await subscribe(phone, SUB);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    send.mockRejectedValueOnce(new Error('sin red'));
    expect(await notify(ctx.userId, 'reports')).toBe(0);
    expect(await isSubscribed(phone)).toBe(true);
    send.mockRejectedValueOnce(new WebPushError('gone', 410, {}, '', SUB.endpoint));
    expect(await notify(ctx.userId, 'reports')).toBe(0);
    expect(await isSubscribed(phone)).toBe(false);
    await expect(notifyTest(phone)).rejects.toThrow('no tiene los avisos activados');
    log.mockRestore();
  });
  it('un agente que pide permiso avisa al teléfono sin contar qué quiere hacer', async () => {
    const ctx = await newUser();
    await subscribe(await device(ctx), SUB);
    const ai = await fakeAi(() => ({ calls: [{ name: 'create_project', args: { name: 'Proyecto secreto' } }] }));
    try {
      await saveProvider(ctx, { kind: 'openai_compatible', label: 'Prueba', baseUrl: ai.url, model: 'modelo-de-prueba' });
      const { runId } = await sendMessage(ctx, { text: 'crea un proyecto', agentKey: 'software' });
      await runIn(runId, 'waiting');
      await until(async () => send.mock.calls.length > 0);
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]![1]).not.toContain('secreto');
      expect(JSON.parse(send.mock.calls[0]![1] as string).url).toBe('/bandeja');
    } finally { await ai.close(); }
  });
  it('al cerrar la sesión de un teléfono deja de recibirlos', async () => {
    const ctx = await newUser();
    const [me, phone] = [await device(ctx), await device(ctx)];
    await subscribe(phone, SUB);
    await closeDevice(me, null);
    expect(await notify(ctx.userId, 'approvals')).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });
});
