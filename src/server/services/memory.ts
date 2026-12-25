import 'server-only';
import { and, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { MEMORY_CATEGORIES, MEMORY_KINDS } from '@/domain/entities';
import { fold } from '@/domain/format';
import { db, t, type Tx } from '../db';
import { AppError } from '../errors';
import { logActivity, type Ctx } from './activity';

export type MemoryRow = typeof t.memories.$inferSelect;
export const memoryLine = (m: Pick<MemoryRow, 'factKey' | 'content'>) => (m.factKey ? `${m.factKey}: ${m.content}` : m.content);

const alive = (userId: string) => and(eq(t.memories.userId, userId), or(isNull(t.memories.expiresAt), gt(t.memories.expiresAt, new Date())));

/**
 * Buscador de memoria. Hoy usa la búsqueda de texto en español de PostgreSQL;
 * una versión vectorial solo tendría que implementar esta misma función.
 */
export async function searchMemories(userId: string, query: string, limit = 10): Promise<MemoryRow[]> {
  const words = [...new Set(fold(query).match(/[a-z0-9ñ]{3,}/g) ?? [])].slice(0, 24);
  if (!words.length) return [];
  const text = sql`to_tsvector('spanish', unaccent(coalesce(${t.memories.factKey}, '') || ' ' || ${t.memories.content}))`;
  const q = sql`to_tsquery('spanish', ${words.join(' | ')})`;
  return db.select().from(t.memories).where(and(alive(userId), sql`${text} @@ ${q}`)).orderBy(desc(sql`ts_rank(${text}, ${q})`)).limit(limit);
}

/** Lo que un agente sabe al empezar: hechos confirmados y lo relacionado con la petición. */
export async function memoriesFor(userId: string, input: string): Promise<MemoryRow[]> {
  const [facts, related] = await Promise.all([
    db.select().from(t.memories).where(and(alive(userId), eq(t.memories.status, 'confirmed'), inArray(t.memories.category, ['profile', 'preference']))).orderBy(desc(t.memories.updatedAt)).limit(15),
    searchMemories(userId, input, 10),
  ]);
  const found = [...new Map([...facts, ...related.filter((m) => m.status === 'confirmed')].map((m) => [m.id, m])).values()];
  if (found.length) await db.update(t.memories).set({ lastUsedAt: new Date() }).where(inArray(t.memories.id, found.map((m) => m.id)));
  return found;
}

const normal = (s: string) => fold(s).replace(/\s+/g, ' ');

/**
 * Un agente solo puede proponer lo que el usuario ha escrito: la cita se comprueba por código.
 * Queda sin confirmar hasta que el usuario la acepta.
 */
export async function proposeMemory(
  ctx: Ctx, p: { content: string; kind: 'long' | 'short' | 'fact'; category: string; factKey?: string; quote: string }, userTexts: string[], base: Tx = db,
): Promise<MemoryRow> {
  const quote = normal(p.quote);
  if (quote.length < 4 || !userTexts.some((x) => normal(x).includes(quote))) {
    throw new AppError(422, 'La cita no aparece en los mensajes del usuario. No se guardan suposiciones: usa palabras literales del usuario o pregúntale.');
  }
  if (p.kind === 'fact' && !p.factKey) throw new AppError(422, 'Un dato estructurado necesita factKey.');
  return base.transaction(async (tx) => {
    const [row] = await tx.insert(t.memories).values({
      userId: ctx.userId, content: p.content, kind: p.kind, category: p.category, factKey: p.kind === 'fact' ? p.factKey : null,
      status: 'unverified', source: 'agent', sourceRunId: ctx.actor.runId, evidence: p.quote,
      expiresAt: p.kind === 'short' ? new Date(Date.now() + 7 * 86_400_000) : null,
    }).onConflictDoNothing().returning();
    if (!row) throw new AppError(409, `Ya hay un dato llamado "${p.factKey}". Pide al usuario que lo edite en Memoria si ha cambiado.`);
    await logActivity(ctx, { action: 'propose', entity: 'memories', entityId: row.id, summary: p.content }, tx);
    return row;
  });
}

export async function confirmMemory(ctx: Ctx, id: string): Promise<void> {
  const [row] = await db.update(t.memories).set({ status: 'confirmed', updatedAt: new Date() })
    .where(and(eq(t.memories.id, id), eq(t.memories.userId, ctx.userId))).returning({ content: t.memories.content });
  if (!row) throw new AppError(404, 'Ese recuerdo ya no existe.');
  await logActivity(ctx, { action: 'confirm', entity: 'memories', entityId: id, summary: row.content });
}

export const memoryLabels = { kind: MEMORY_KINDS, category: MEMORY_CATEGORIES };
