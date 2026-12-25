import 'server-only';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db, t } from '../db';

export interface QuickData {
  expense: string[]; income: string[]; accountId: string | null;
  symbols: { symbol: string; instrument: string }[]; setups: string[]; tradeAccountId: string | null; risk: number | null;
}
const top = (xs: (string | null)[], n: number) => {
  const count = new Map<string, number>();
  for (const x of xs) if (x) count.set(x, (count.get(x) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
};

/** Lo que más se repite en lo último que se ha apuntado: con eso, un registro son tres toques. */
export async function quickData(userId: string): Promise<QuickData> {
  const [txs, trades] = await Promise.all([
    db.select({ kind: t.transactions.kind, category: t.transactions.category, accountId: t.transactions.accountId }).from(t.transactions)
      .where(and(eq(t.transactions.userId, userId), eq(t.transactions.sourceModule, 'manual'), inArray(t.transactions.kind, ['expense', 'income']))).orderBy(desc(t.transactions.createdAt)).limit(200),
    db.select({ symbol: t.trades.symbol, instrument: t.trades.instrument, setup: t.trades.setup, accountId: t.trades.accountId, risk: t.trades.riskAmount }).from(t.trades)
      .where(eq(t.trades.userId, userId)).orderBy(desc(t.trades.openedAt)).limit(100),
  ]);
  return {
    expense: top(txs.filter((x) => x.kind === 'expense').map((x) => x.category), 7), income: top(txs.filter((x) => x.kind === 'income').map((x) => x.category), 7), accountId: txs[0]?.accountId ?? null,
    symbols: top(trades.map((x) => x.symbol), 6).map((symbol) => ({ symbol, instrument: trades.find((x) => x.symbol === symbol)!.instrument })),
    setups: top(trades.map((x) => x.setup), 5), tradeAccountId: trades[0]?.accountId ?? null, risk: trades[0]?.risk ?? null,
  };
}
