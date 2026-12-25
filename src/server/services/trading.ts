import 'server-only';
import { and, asc, desc, eq, isNull, or } from 'drizzle-orm';
import { capitalAt, ruleAt, snapshotAt } from '@/domain/trading';
import { db, t, type Tx } from '../db';
import type { Ctx } from './activity';

const history = (tx: Tx, userId: string) => Promise.all([
  tx.select().from(t.capitalMovements).where(eq(t.capitalMovements.userId, userId)).orderBy(desc(t.capitalMovements.at)),
  tx.select().from(t.riskRules).where(eq(t.riskRules.userId, userId)).orderBy(desc(t.riskRules.since)),
  tx.select().from(t.trades).where(eq(t.trades.userId, userId)).orderBy(desc(t.trades.openedAt)),
]);

export async function loadTrading(ctx: Pick<Ctx, 'userId'>) {
  const [[movements, rules, trades], benchmarks] = await Promise.all([
    history(db, ctx.userId),
    db.select().from(t.benchmarks).where(eq(t.benchmarks.userId, ctx.userId)).orderBy(asc(t.benchmarks.name)),
  ]);
  const now = new Date();
  // Capital y regla de hoy: sirven para la próxima operación, nunca para juzgar las anteriores.
  return { trades, benchmarks, movements, rules, capital: capitalAt(movements, trades, now), rule: ruleAt(rules, now), next: snapshotAt(movements, rules, trades, now) };
}
export type TradeRow = Awaited<ReturnType<typeof loadTrading>>['trades'][number];

/** Lo que estaba vigente en ese momento, para grabarlo en la operación. */
export async function snapshotFor(tx: Tx, userId: string, at: Date, exceptId?: string) {
  const [movements, rules, trades] = await history(tx, userId);
  return snapshotAt(movements, rules, trades.filter((x) => x.id !== exceptId), at);
}

/** Al completar el historial de capital se rellenan las operaciones que no tenían dato. Lo ya grabado no se toca. */
export async function fillSnapshots(tx: Tx, userId: string): Promise<void> {
  const [movements, rules, trades] = await history(tx, userId);
  for (const x of trades.filter((y) => y.capitalAtOpen === null || y.riskLimitAtOpen === null)) {
    const s = snapshotAt(movements, rules, trades, x.openedAt);
    const next = { capitalAtOpen: x.capitalAtOpen ?? s.capitalAtOpen, riskLimitAtOpen: x.riskLimitAtOpen ?? (x.capitalAtOpen === null || x.capitalAtOpen === s.capitalAtOpen ? s.riskLimitAtOpen : null) };
    if (next.capitalAtOpen === x.capitalAtOpen && next.riskLimitAtOpen === x.riskLimitAtOpen) continue;
    await tx.update(t.trades).set(next).where(and(eq(t.trades.id, x.id), or(isNull(t.trades.capitalAtOpen), isNull(t.trades.riskLimitAtOpen))));
  }
}
