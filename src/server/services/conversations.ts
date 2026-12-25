import 'server-only';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { isAgentKey, type AgentKey } from '@/domain/modules';
import { getTool, toolsOf } from '../agents/registry';
import { ACTIVE, createRun, isUnique, kick } from '../agents/runtime';
import { db, nested, t, type Tx } from '../db';
import { AppError, notFound } from '../errors';
import { logActivity, type Ctx } from './activity';
import { getDocument } from './documents';
import { loadRuns, type RunView } from './runs';

export const listConversations = (userId: string, agentKey?: string) =>
  db.select({ id: t.conversations.id, title: t.conversations.title, agentKey: t.conversations.agentKey, updatedAt: t.conversations.updatedAt }).from(t.conversations)
    .where(and(eq(t.conversations.userId, userId), agentKey ? eq(t.conversations.agentKey, agentKey) : undefined)).orderBy(desc(t.conversations.updatedAt)).limit(100);
export type ConversationRow = Awaited<ReturnType<typeof listConversations>>[number];

async function getConversation(userId: string, id: string) {
  const [c] = await db.select().from(t.conversations).where(and(eq(t.conversations.id, id), eq(t.conversations.userId, userId)));
  if (!c) throw notFound('Esa conversación');
  return c;
}

export interface MessageView { id: string; content: string; attachments: { id: string; name: string }[]; createdAt: string; run: RunView | null }

export interface Thread { id: string; title: string; agentKey: string; messages: MessageView[]; /** Hay mensajes más antiguos que el primero de la lista. */ more: boolean }
export const PAGE = 30;

/** Los mensajes más recientes, o los anteriores a `before`. Siempre en orden de lectura. */
export async function loadConversation(userId: string, id: string, o: { before?: string; limit?: number } = {}): Promise<Thread> {
  const c = await getConversation(userId, id);
  const limit = Math.min(o.limit ?? PAGE, 100);
  const rows = await db.select().from(t.messages).where(and(
    eq(t.messages.conversationId, id),
    // Fecha e identificador juntos: dos mensajes del mismo instante no se pierden ni se repiten entre páginas.
    o.before ? sql`(${t.messages.createdAt}, ${t.messages.id}) < (select m.created_at, m.id from messages m where m.id = ${o.before} and m.conversation_id = ${id})` : undefined,
  )).orderBy(desc(t.messages.createdAt), desc(t.messages.id)).limit(limit + 1);
  const page = rows.slice(0, limit).reverse();
  const runs = await loadRuns(userId, page.flatMap((m) => m.runId ?? []));
  return {
    id: c.id, title: c.title, agentKey: c.agentKey, more: rows.length > limit,
    messages: page.map((m) => ({ id: m.id, content: m.content, attachments: m.attachments, createdAt: m.createdAt.toISOString(), run: (m.runId && runs.get(m.runId)) || null })),
  };
}

const BUSY = 'Hay una respuesta en curso en esta conversación. Espera a que termine o cancélala.';

/** Conversación lista para escribir en ella. Queda bloqueada hasta el final de la transacción: dos envíos a la vez se atienden por orden. */
async function openThread(tx: Tx, ctx: Ctx, conversationId: string | undefined, agentKey: AgentKey, text: string): Promise<string> {
  if (conversationId) {
    const [c] = await tx.select({ id: t.conversations.id }).from(t.conversations).where(and(eq(t.conversations.id, conversationId), eq(t.conversations.userId, ctx.userId))).for('update');
    if (!c) throw notFound('Esa conversación');
    const [busy] = await tx.select({ id: t.runs.id }).from(t.runs).where(and(eq(t.runs.conversationId, conversationId), inArray(t.runs.status, [...ACTIVE]))).limit(1);
    if (busy) throw new AppError(409, BUSY);
    await tx.update(t.conversations).set({ updatedAt: new Date(), agentKey }).where(eq(t.conversations.id, c.id));
    return c.id;
  }
  const title = text.replace(/\s+/g, ' ').trim();
  const [c] = await tx.insert(t.conversations).values({ userId: ctx.userId, agentKey, title: title.length > 70 ? `${title.slice(0, 69)}…` : title }).returning({ id: t.conversations.id });
  return c!.id;
}

type Sent = { conversationId: string; runId: string };
/** Un envío repetido (doble clic, red que reintenta) devuelve el primero en lugar de crear otro. */
async function once(ctx: Ctx, requestId: string | undefined, send: () => Promise<Sent>): Promise<Sent & { repeated?: boolean }> {
  const earlier = async (): Promise<(Sent & { repeated: boolean }) | null> => {
    if (!requestId) return null;
    const [m] = await db.select({ conversationId: t.messages.conversationId, runId: t.messages.runId }).from(t.messages).where(and(eq(t.messages.userId, ctx.userId), eq(t.messages.requestId, requestId)));
    return m?.runId ? { conversationId: m.conversationId, runId: m.runId, repeated: true } : null;
  };
  const done = await earlier();
  if (done) return done;
  try {
    return await send();
  } catch (e) {
    // El envío gemelo pudo entrar justo antes: ocupa la conversación o la clave.
    const twin = isUnique(e) || (e instanceof AppError && e.status === 409) ? await earlier() : null;
    if (twin) return twin;
    if (isUnique(e)) throw new AppError(409, BUSY);
    throw e;
  }
}

export async function sendMessage(ctx: Ctx, i: { text: string; agentKey: string; conversationId?: string; attachments?: string[]; requestId?: string }): Promise<Sent> {
  if (!isAgentKey(i.agentKey)) throw new AppError(422, 'Ese agente no existe.');
  const agentKey = i.agentKey;
  const files = await Promise.all((i.attachments ?? []).map(async (id) => { const d = await getDocument(ctx.userId, id); return { id: d.id, name: d.name }; }));
  const sent = await once(ctx, i.requestId, () => nested(async (tx) => {
    // Conversación, mensaje y ejecución entran juntos: si algo falla no queda nada a medias.
    const conversationId = await openThread(tx, ctx, i.conversationId, agentKey, i.text);
    const runId = await createRun(ctx, { agentKey, trigger: 'chat', input: i.text, conversationId, attachments: files }, tx);
    await tx.insert(t.messages).values({ userId: ctx.userId, conversationId, content: i.text, attachments: files, runId, requestId: i.requestId, createdAt: new Date() });
    return { conversationId, runId };
  }));
  kick(sent.runId);
  return { conversationId: sent.conversationId, runId: sent.runId };
}

/** Consulta directa: ejecuta una herramienta de lectura sin modelo de IA y muestra su resultado. */
export async function runDirect(ctx: Ctx, i: { tool: string; input: unknown; agentKey: string; conversationId?: string; requestId?: string }): Promise<Sent> {
  const tool = getTool(i.tool);
  if (!isAgentKey(i.agentKey) || tool?.risk !== 'read' || !toolsOf(i.agentKey).includes(tool)) throw new AppError(404, 'Esa consulta no existe.');
  const agentKey = i.agentKey;
  const input = tool.schema.parse(i.input ?? {});
  const { conversationId, runId } = await once(ctx, i.requestId, async () => {
    const out = await tool.run({ ...ctx, userTexts: [] }, input as never);
    return db.transaction(async (tx) => {
      const thread = await openThread(tx, ctx, i.conversationId, agentKey, tool.label);
      const now = new Date();
      const [run] = await tx.insert(t.runs).values({ userId: ctx.userId, conversationId: thread, agentKey, trigger: 'direct', input: tool.label, status: 'done', startedAt: now, finishedAt: now }).returning({ id: t.runs.id });
      await tx.insert(t.runSteps).values({ userId: ctx.userId, runId: run!.id, kind: 'tool', name: tool.name, input, summary: out.summary, blocks: out.blocks ?? [], status: 'done', finishedAt: now });
      await tx.insert(t.messages).values({ userId: ctx.userId, conversationId: thread, content: tool.label, runId: run!.id, requestId: i.requestId, createdAt: now });
      return { conversationId: thread, runId: run!.id };
    });
  });
  return { conversationId, runId };
}

export async function renameConversation(ctx: Ctx, id: string, title: string): Promise<void> {
  await getConversation(ctx.userId, id);
  await db.update(t.conversations).set({ title }).where(eq(t.conversations.id, id));
}
export async function deleteConversation(ctx: Ctx, id: string): Promise<void> {
  const c = await getConversation(ctx.userId, id);
  await db.delete(t.conversations).where(eq(t.conversations.id, id));
  await logActivity(ctx, { action: 'delete', entity: 'conversations', summary: c.title });
}
