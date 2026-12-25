import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, expect, it } from 'vitest';
import { saveProvider } from '@/server/ai';
import { closeDb, db, t } from '@/server/db';
import type { Ctx } from '@/server/services/activity';
import { loadConversation, runDirect, sendMessage } from '@/server/services/conversations';
import { fakeAi, type Reply } from '../support/fake-ai';
import { newUser, runIn } from '../support/user';

let ai: Awaited<ReturnType<typeof fakeAi>> | null = null;
afterEach(async () => { await ai?.close(); ai = null; });
afterAll(closeDb);
async function setup(handler: () => Reply | Promise<Reply>): Promise<Ctx> {
  const ctx = await newUser();
  ai = await fakeAi(handler);
  await saveProvider(ctx, { kind: 'openai_compatible', label: 'Prueba', baseUrl: ai.url, model: 'modelo-de-prueba' });
  return ctx;
}

it('una conversación de 230 mensajes abre por lo último y se recorre entera hacia atrás', async () => {
  const ctx = await newUser();
  const [c] = await db.insert(t.conversations).values({ userId: ctx.userId, agentKey: 'kiriki', title: 'Larga' }).returning();
  // De tres en tres comparten instante: el cursor no puede apoyarse solo en la fecha.
  await db.insert(t.messages).values(Array.from({ length: 230 }, (_, i) => ({ userId: ctx.userId, conversationId: c!.id, content: `m${i}`, createdAt: new Date(1_760_000_000_000 + Math.floor(i / 3) * 1000) })));
  const all = (await db.select().from(t.messages).where(eq(t.messages.conversationId, c!.id)).orderBy(t.messages.createdAt, t.messages.id)).map((m) => m.id);

  let page = await loadConversation(ctx.userId, c!.id);
  expect(page.messages.map((m) => m.id)).toEqual(all.slice(-30));
  const seen = page.messages.map((m) => m.id);
  while (page.more) {
    page = await loadConversation(ctx.userId, c!.id, { before: seen[0], limit: 50 });
    seen.unshift(...page.messages.map((m) => m.id));
  }
  expect(seen).toEqual(all);
  await expect(loadConversation((await newUser()).userId, c!.id)).rejects.toThrow('ya no existe');
});

it('un cursor de otra conversación no enseña mensajes', async () => {
  const ctx = await newUser();
  const [a, b] = await db.insert(t.conversations).values([1, 2].map(() => ({ userId: ctx.userId, agentKey: 'kiriki', title: 'x' }))).returning();
  const [m] = await db.insert(t.messages).values({ userId: ctx.userId, conversationId: a!.id, content: 'x' }).returning();
  expect((await loadConversation(ctx.userId, b!.id, { before: m!.id })).messages).toEqual([]);
});

it('dos envíos a la vez en la misma conversación: entra uno y el otro recibe un aviso', async () => {
  const ctx = await setup(() => ({ text: 'ok', delay: 100 }));
  const first = await sendMessage(ctx, { text: 'hola', agentKey: 'kiriki' });
  await runIn(first.runId, 'done');
  const r = await Promise.allSettled(['a', 'b', 'c'].map((text) => sendMessage(ctx, { text, agentKey: 'kiriki', conversationId: first.conversationId })));
  expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected', 'rejected']);
  expect(r.filter((x) => x.status === 'rejected').every((x) => (x.reason as { status: number }).status === 409)).toBe(true);
  expect((await loadConversation(ctx.userId, first.conversationId)).messages).toHaveLength(2);
});

it('el mismo envío repetido, seguido o a la vez, crea un solo mensaje y una sola conversación', async () => {
  const ctx = await setup(() => ({ text: 'ok' }));
  const requestId = randomUUID();
  const send = () => sendMessage(ctx, { text: 'hola', agentKey: 'kiriki', requestId });
  const all = [...await Promise.all([send(), send(), send()]), await send()];
  expect(new Set(all.map((x) => x.runId)).size).toBe(1);
  expect(await db.select().from(t.conversations).where(eq(t.conversations.userId, ctx.userId))).toHaveLength(1);
  expect(await db.select().from(t.messages).where(eq(t.messages.userId, ctx.userId))).toHaveLength(1);
  const direct = () => runDirect(ctx, { tool: 'finance_overview', input: {}, agentKey: 'finance', requestId: '7d9f3c3e-6b0c-4d5a-9f57-0d7c1f5a1b11' });
  const twice = await Promise.all([direct(), direct()]);
  expect(twice[0]!.runId).toBe(twice[1]!.runId);
});
