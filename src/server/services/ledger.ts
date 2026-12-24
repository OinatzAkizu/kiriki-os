import 'server-only';
import { and, eq, notInArray } from 'drizzle-orm';
import { netPnl } from '@/domain/trading';
import { dayIn } from '@/domain/time';
import { t, type Tx } from '../db';
import type { Ctx } from './activity';

type Entry = { part: string; kind: 'income' | 'expense'; amount: number; category: string; description: string };

/**
 * Los módulos que generan dinero no duplican apuntes: cada registro es dueño de los suyos,
 * identificados por (módulo, registro, parte). Guardar de nuevo actualiza; borrar elimina.
 */
async function sync(
  tx: Tx, ctx: Ctx, module: string, sourceId: string, target: { date: string; accountId: string } | null, entries: Entry[], isDemo: boolean,
): Promise<void> {
  const keep = target ? entries.filter((e) => e.amount > 0) : [];
  const mine = and(eq(t.transactions.userId, ctx.userId), eq(t.transactions.sourceModule, module), eq(t.transactions.sourceId, sourceId));
  await tx.delete(t.transactions).where(keep.length ? and(mine, notInArray(t.transactions.sourcePart, keep.map((e) => e.part))) : mine);
  for (const { part, ...e } of keep) {
    const values = { ...e, ...target!, updatedAt: new Date() };
    await tx.insert(t.transactions)
      .values({ ...values, userId: ctx.userId, sourceModule: module, sourceId, sourcePart: part, isDemo })
      .onConflictDoUpdate({
        target: [t.transactions.userId, t.transactions.sourceModule, t.transactions.sourceId, t.transactions.sourcePart],
        set: values,
      });
  }
}

export async function syncMatch(tx: Tx, ctx: Ctx, m: typeof t.matches.$inferSelect): Promise<void> {
  const name = `${m.homeTeam} – ${m.awayTeam}`;
  const target = m.status === 'done' && m.paidAt && m.accountId ? { date: m.paidAt, accountId: m.accountId } : null;
  await sync(tx, ctx, 'refereeing', m.id, target, [
    { part: 'fee', kind: 'income', amount: m.fee, category: 'Arbitraje', description: name },
    { part: 'travel', kind: 'income', amount: m.travelAmount, category: 'Desplazamiento arbitral', description: name },
  ], m.isDemo);
}

export async function syncTrade(tx: Tx, ctx: Ctx, tr: typeof t.trades.$inferSelect): Promise<void> {
  const net = netPnl(tr);
  const target = tr.closedAt && net !== null && tr.accountId ? { date: dayIn(tr.closedAt, ctx.tz), accountId: tr.accountId } : null;
  await sync(tx, ctx, 'trading', tr.id, target, [
    { part: 'result', kind: (net ?? 0) >= 0 ? 'income' : 'expense', amount: Math.abs(net ?? 0), category: 'Trading', description: `Operación ${tr.symbol}` },
  ], tr.isDemo);
}

export async function syncOpportunity(tx: Tx, ctx: Ctx, o: typeof t.opportunities.$inferSelect): Promise<void> {
  const target = o.stage === 'won' && o.paidAt && o.accountId ? { date: o.paidAt, accountId: o.accountId } : null;
  await sync(tx, ctx, 'business', o.id, target, [
    { part: 'value', kind: 'income', amount: o.value ?? 0, category: 'Negocios', description: o.name },
  ], o.isDemo);
}

export async function clearLedger(tx: Tx, ctx: Ctx, sourceId: string): Promise<void> {
  await tx.delete(t.transactions).where(and(eq(t.transactions.userId, ctx.userId), eq(t.transactions.sourceId, sourceId)));
}
