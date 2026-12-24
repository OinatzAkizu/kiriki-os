import 'server-only';
import { asc, desc, eq } from 'drizzle-orm';
import { db, t } from '../db';
import type { Ctx } from './activity';

export async function loadTrading(ctx: Pick<Ctx, 'userId'>) {
  const [trades, benchmarks, user] = await Promise.all([
    db.select().from(t.trades).where(eq(t.trades.userId, ctx.userId)).orderBy(desc(t.trades.openedAt)),
    db.select().from(t.benchmarks).where(eq(t.benchmarks.userId, ctx.userId)).orderBy(asc(t.benchmarks.name)),
    db.query.users.findFirst({ where: eq(t.users.id, ctx.userId), columns: { preferences: true } }),
  ]);
  return { trades, benchmarks, capital: user?.preferences.tradingCapital ?? null, maxRisk: user?.preferences.maxRiskPercent ?? null };
}
export type TradeRow = Awaited<ReturnType<typeof loadTrading>>['trades'][number];
