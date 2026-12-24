import 'server-only';
import { db, t, type Tx } from '../db';

/** Quién realiza una acción: queda en el historial. */
export interface Actor { type: 'user' | 'agent' | 'system'; agentKey?: string; runId?: string }
export const USER: Actor = { type: 'user' };
export const SYSTEM: Actor = { type: 'system' };

/** Contexto mínimo de cualquier operación: de quién son los datos y en qué zona horaria vive. */
export interface Ctx { userId: string; tz: string; currency: string; actor: Actor }

export async function logActivity(
  ctx: Pick<Ctx, 'userId' | 'actor'>, entry: { action: string; entity: string; entityId?: string; summary: string }, tx: Tx = db,
): Promise<void> {
  await tx.insert(t.activity).values({
    userId: ctx.userId, actor: ctx.actor.type, agentKey: ctx.actor.agentKey, runId: ctx.actor.runId,
    ...entry, summary: entry.summary.slice(0, 300),
  });
}
