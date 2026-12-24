import { round2, sum } from './format';
import { dayIn, monthOf, weekStart, type Day } from './time';

export interface TradeLike {
  id: string;
  symbol: string;
  direction: string;
  openedAt: Date;
  closedAt: Date | null;
  riskAmount: number | null;
  pnl: number | null;
  fees: number;
  setup: string | null;
  followedPlan: boolean;
  mistakes: string[];
}

/** Una operación cuenta en las estadísticas cuando está cerrada y tiene resultado. */
export const isClosed = <T extends TradeLike>(t: T): t is T & { closedAt: Date; pnl: number } =>
  t.closedAt !== null && t.pnl !== null;
export const netPnl = (t: { pnl: number | null; fees: number }): number | null =>
  t.pnl === null ? null : round2(t.pnl - t.fees);
/** Múltiplo de riesgo. Sin riesgo anotado no hay R: no se estima. */
export function rOf(t: { pnl: number | null; fees: number; riskAmount: number | null }): number | null {
  const net = netPnl(t);
  return net === null || !t.riskAmount ? null : net / t.riskAmount;
}

export interface TradingStats {
  count: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number | null;
  net: number;
  fees: number;
  grossProfit: number;
  grossLoss: number;
  /** null cuando no hay pérdidas: el cociente no existe. */
  profitFactor: number | null;
  expectancy: number | null;
  expectancyR: number | null;
  totalR: number;
  withRisk: number;
  avgWin: number | null;
  avgLoss: number | null;
  maxDrawdown: number;
  maxDrawdownR: number;
  best: number | null;
  worst: number | null;
}

function drawdown(values: number[]): number {
  let peak = 0;
  let equity = 0;
  let worst = 0;
  for (const v of values) {
    equity += v;
    peak = Math.max(peak, equity);
    worst = Math.max(worst, peak - equity);
  }
  return round2(worst);
}

const byClose = (a: { closedAt: Date }, b: { closedAt: Date }) => a.closedAt.getTime() - b.closedAt.getTime();

export function computeStats(all: readonly TradeLike[]): TradingStats {
  const closed = all.filter(isClosed).sort(byClose);
  const nets = closed.map((t) => netPnl(t) ?? 0);
  const rs = closed.map(rOf).filter((r): r is number => r !== null);
  const wins = nets.filter((n) => n > 0);
  const losses = nets.filter((n) => n < 0);
  const grossProfit = sum(wins);
  const grossLoss = Math.abs(sum(losses));
  const n = closed.length;
  return {
    count: n,
    wins: wins.length,
    losses: losses.length,
    breakeven: n - wins.length - losses.length,
    winRate: n ? wins.length / n : null,
    net: sum(nets),
    fees: sum(closed.map((t) => t.fees)),
    grossProfit,
    grossLoss,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
    expectancy: n ? round2(sum(nets) / n) : null,
    expectancyR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
    totalR: rs.reduce((a, b) => a + b, 0),
    withRisk: rs.length,
    avgWin: wins.length ? round2(grossProfit / wins.length) : null,
    avgLoss: losses.length ? round2(-grossLoss / losses.length) : null,
    maxDrawdown: drawdown(nets),
    maxDrawdownR: drawdown(rs),
    best: n ? Math.max(...nets) : null,
    worst: n ? Math.min(...nets) : null,
  };
}

export function equityCurve(all: readonly TradeLike[], tz: string): { x: Day; y: number }[] {
  const perDay = new Map<Day, number>();
  let equity = 0;
  for (const t of all.filter(isClosed).sort(byClose)) {
    equity = round2(equity + (netPnl(t) ?? 0));
    perDay.set(dayIn(t.closedAt, tz), equity);
  }
  return [...perDay].map(([x, y]) => ({ x, y }));
}

export interface TradeGroup { key: string; stats: TradingStats }

export function groupStats(all: readonly TradeLike[], keyOf: (t: TradeLike & { closedAt: Date }) => string): TradeGroup[] {
  const groups = new Map<string, TradeLike[]>();
  for (const t of all.filter(isClosed)) {
    const k = keyOf(t);
    const g = groups.get(k);
    if (g) g.push(t);
    else groups.set(k, [t]);
  }
  return [...groups].map(([key, ts]) => ({ key, stats: computeStats(ts) }));
}

export const byPeriod = (all: readonly TradeLike[], grain: 'week' | 'month', tz: string): TradeGroup[] =>
  groupStats(all, (t) => {
    const d = dayIn(t.closedAt, tz);
    return grain === 'week' ? weekStart(d) : monthOf(d);
  }).sort((a, b) => a.key.localeCompare(b.key));

export const bySymbol = (all: readonly TradeLike[]): TradeGroup[] =>
  groupStats(all, (t) => t.symbol).sort((a, b) => b.stats.net - a.stats.net);

export interface PlanReview {
  onPlan: TradingStats;
  offPlan: TradingStats;
  mistakes: { name: string; count: number; net: number }[];
  /** Operaciones cuyo riesgo supera el máximo configurado. */
  oversized: { id: string; symbol: string; risk: number; limit: number }[];
}

export function reviewPlan(all: readonly TradeLike[], capital?: number | null, maxRiskPercent?: number | null): PlanReview {
  const closed = all.filter(isClosed);
  const mistakes = new Map<string, { count: number; net: number }>();
  for (const t of closed) {
    for (const m of t.mistakes) {
      const e = mistakes.get(m) ?? { count: 0, net: 0 };
      e.count += 1;
      e.net = round2(e.net + (netPnl(t) ?? 0));
      mistakes.set(m, e);
    }
  }
  const limit = capital && maxRiskPercent ? round2((capital * maxRiskPercent) / 100) : null;
  return {
    onPlan: computeStats(closed.filter((t) => t.followedPlan)),
    offPlan: computeStats(closed.filter((t) => !t.followedPlan)),
    mistakes: [...mistakes].map(([name, e]) => ({ name, ...e })).sort((a, b) => a.net - b.net),
    oversized: limit === null ? [] : all
      .filter((t) => (t.riskAmount ?? 0) > limit)
      .map((t) => ({ id: t.id, symbol: t.symbol, risk: t.riskAmount ?? 0, limit })),
  };
}
