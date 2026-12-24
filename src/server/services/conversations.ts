import 'server-only';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { isAgentKey, type AgentKey } from '@/domain/modules';
import { getTool, toolsOf } from '../agents/registry';
import { ACTIVE, createRun, kick } from '../agents/runtime';
import { db, t } from '../db';
import { AppError, notFound } from '../errors';
import { logActivity, type Ctx } from './activity';
import { getDocument } from './documents';
import { loadRun, type RunView } from './runs';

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

export async function loadConversation(userId: string, id: string): Promise<{ id: string; title: string; agentKey: string; messages: MessageView[] }> {
  const c = await getConversation(userId, id);
  const rows = await db.select().from(t.messages).where(eq(t.messages.conversationId, id)).orderBy(asc(t.messages.createdAt)).limit(200);
  return {
    id: c.id, title: c.title, agentKey: c.agentKey,
    messages: await Promise.all(rows.map(async (m) => ({ id: m.id, content: m.content, attachments: m.attachments, createdAt: m.createdAt.toISOString(), run: m.runId ? await loadRun(userId, m.runId) : null }))),
  };
}

async function openThread(ctx: Ctx, conversationId: string | undefined, agentKey: AgentKey, text: string): Promise<string> {
  if (conversationId) {
    const c = await getConversation(ctx.userId, conversationId);
    const [busy] = await db.select({ id: t.runs.id }).from(t.runs).where(and(eq(t.runs.conversationId, conversationId), inArray(t.runs.status, [...ACTIVE]))).limit(1);
    if (busy) throw new AppError(409, 'Hay una respuesta en curso en esta conversación. Espera a que termine o cancélala.');
    await db.update(t.conversations).set({ updatedAt: new Date(), agentKey }).where(eq(t.conversations.id, c.id));
    return c.id;
  }
  const title = text.replace(/\s+/g, ' ').trim();
  const [c] = await db.insert(t.conversations).values({ userId: ctx.userId, agentKey, title: title.length > 70 ? `${title.slice(0, 69)}…` : title }).returning({ id: t.conversations.id });
  return c!.id;
}

export async function sendMessage(ctx: Ctx, i: { text: string; agentKey: string; conversationId?: string; attachments?: string[] }): Promise<{ conversationId: string; runId: string }> {
  if (!isAgentKey(i.agentKey)) throw new AppError(422, 'Ese agente no existe.');
  const files = await Promise.all((i.attachments ?? []).map(async (id) => { const d = await getDocument(ctx.userId, id); return { id: d.id, name: d.name }; }));
  const conversationId = await openThread(ctx, i.conversationId, i.agentKey, i.text);
  const [m] = await db.insert(t.messages).values({ userId: ctx.userId, conversationId, content: i.text, attachments: files }).returning({ id: t.messages.id });
  try {
    const runId = await createRun(ctx, { agentKey: i.agentKey, trigger: 'chat', input: i.text, conversationId, attachments: files });
    await db.update(t.messages).set({ runId }).where(eq(t.messages.id, m!.id));
    kick(runId);
    return { conversationId, runId };
  } catch (e) {
    // No queda una conversación a medias si no se ha podido empezar.
    await db.delete(t.messages).where(eq(t.messages.id, m!.id));
    if (!i.conversationId) await db.delete(t.conversations).where(eq(t.conversations.id, conversationId));
    throw e;
  }
}

/** Consulta directa: ejecuta una herramienta de lectura sin modelo de IA y muestra su resultado. */
export async function runDirect(ctx: Ctx, i: { tool: string; input: unknown; agentKey: string; conversationId?: string }): Promise<{ conversationId: string; runId: string }> {
  const tool = getTool(i.tool);
  if (!isAgentKey(i.agentKey) || tool?.risk !== 'read' || !toolsOf(i.agentKey).includes(tool)) throw new AppError(404, 'Esa consulta no existe.');
  const input = tool.schema.parse(i.input ?? {});
  const out = await tool.run({ ...ctx, userTexts: [] }, input as never);
  const conversationId = await openThread(ctx, i.conversationId, i.agentKey, tool.label);
  const now = new Date();
  const runId = await db.transaction(async (tx) => {
    const [run] = await tx.insert(t.runs).values({ userId: ctx.userId, conversationId, agentKey: i.agentKey, trigger: 'direct', input: tool.label, status: 'done', startedAt: now, finishedAt: now }).returning({ id: t.runs.id });
    await tx.insert(t.runSteps).values({ userId: ctx.userId, runId: run!.id, kind: 'tool', name: tool.name, input, summary: out.summary, blocks: out.blocks ?? [], status: 'done', finishedAt: now });
    await tx.insert(t.messages).values({ userId: ctx.userId, conversationId, content: tool.label, runId: run!.id });
    return run!.id;
  });
  return { conversationId, runId };
}

export async function retryRun(ctx: Ctx, runId: string): Promise<{ runId: string }> {
  const [m] = await db.select().from(t.messages).where(and(eq(t.messages.runId, runId), eq(t.messages.userId, ctx.userId)));
  const run = await db.query.runs.findFirst({ where: and(eq(t.runs.id, runId), eq(t.runs.userId, ctx.userId)) });
  if (!m || !run || !['failed', 'cancelled'].includes(run.status)) throw new AppError(409, 'Solo se puede reintentar una ejecución fallida o cancelada.');
  const point = (to: string | null) => db.update(t.messages).set({ runId: to }).where(eq(t.messages.id, m.id));
  await point(null);
  const next = await createRun(ctx, { agentKey: run.agentKey as AgentKey, trigger: 'chat', input: m.content, conversationId: m.conversationId, attachments: m.attachments })
    .catch(async (e: unknown) => { await point(runId); throw e; });
  await point(next);
  kick(next);
  return { runId: next };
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
