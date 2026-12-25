import { round2, sum } from './format';
import { addDays, addMonths, dayIn, monthOf, weekStart, type Day } from './time';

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
  /** Fotografía del día en que se abrió. null: entonces no había capital o regla registrados. */
  capitalAtOpen: number | null;
  riskLimitAtOpen: number | null;
}

export interface CapitalMovementLike { at: Date; kind: string; amount: number }
export interface RiskRuleLike { since: Date; maxRiskPercent: number }

export interface Capital {
  /** Aportado por ti y no retirado. */
  own: number;
  deposits: number;
  withdrawals: number;
  /** Bonos del bróker aún activos. No son tuyos hasta que se liberan. */
  bonus: number;
  /** Neto de las operaciones cerradas desde el primer movimiento de capital. */
  results: number;
  /** Propio más resultados: la base del límite de riesgo. */
  equity: number;
  /** Lo que muestra la cuenta del bróker: con bonos. */
  total: number;
}

/** Capital en un instante, reconstruido con lo ocurrido hasta entonces. null si no hay nada registrado. */
export function capitalAt(movements: readonly CapitalMovementLike[], trades: readonly Pick<TradeLike, 'closedAt' | 'pnl' | 'fees'>[], at: Date): Capital | null {
  const past = movements.filter((m) => m.at <= at);
  if (!past.length) return null;
  const first = past.reduce((a, m) => (m.at < a ? m.at : a), past[0]!.at);
  const total = (...kinds: string[]) => sum(past.filter((m) => kinds.includes(m.kind)).map((m) => m.amount));
  const deposits = total('opening', 'deposit');
  const withdrawals = total('withdrawal');
  const bonus = round2(total('bonus') - total('bonus_removed'));
  // Lo cerrado antes del primer movimiento ya está dentro del capital inicial.
  const results = sum(trades.filter((t) => t.closedAt !== null && t.closedAt > first && t.closedAt <= at).map((t) => netPnl(t) ?? 0));
  const own = round2(deposits - withdrawals);
  const equity = round2(own + results);
  return { own, deposits, withdrawals, bonus, results, equity, total: round2(equity + bonus) };
}
export const ruleAt = <T extends RiskRuleLike>(rules: readonly T[], at: Date): T | null =>
  rules.filter((r) => r.since <= at).sort((a, b) => b.since.getTime() - a.since.getTime())[0] ?? null;

/** Capital y límite que se graban en una operación al abrirla. */
export function snapshotAt(movements: readonly CapitalMovementLike[], rules: readonly RiskRuleLike[], trades: readonly Pick<TradeLike, 'closedAt' | 'pnl' | 'fees'>[], at: Date): { capitalAtOpen: number | null; riskLimitAtOpen: number | null } {
  const capital = capitalAt(movements, trades, at)?.equity ?? null;
  const rule = ruleAt(rules, at);
  const usable = capital !== null && capital > 0 ? capital : null;
  return { capitalAtOpen: usable, riskLimitAtOpen: usable !== null && rule ? round2((usable * rule.maxRiskPercent) / 100) || null : null };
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

/** Resultados por semana o mes, sin saltarse los que no tienen operaciones: el eje del tiempo es continuo. */
export function byPeriod(all: readonly TradeLike[], grain: 'week' | 'month', tz: string, until?: Day): TradeGroup[] {
  const keyOf = (d: Day) => (grain === 'week' ? weekStart(d) : monthOf(d));
  const found = groupStats(all, (t) => keyOf(dayIn(t.closedAt, tz))).sort((a, b) => a.key.localeCompare(b.key));
  if (!found.length) return [];
  const last = until && keyOf(until) > found.at(-1)!.key ? keyOf(until) : found.at(-1)!.key;
  const known = new Map(found.map((g) => [g.key, g]));
  const out: TradeGroup[] = [];
  for (let k = found[0]!.key; k <= last; k = grain === 'week' ? addDays(k, 7) : addMonths(k, 1)) out.push(known.get(k) ?? { key: k, stats: computeStats([]) });
  return out;
}

export const bySymbol = (all: readonly TradeLike[]): TradeGroup[] =>
  groupStats(all, (t) => t.symbol).sort((a, b) => b.stats.net - a.stats.net);

export interface PlanReview {
  onPlan: TradingStats;
  offPlan: TradingStats;
  mistakes: { name: string; count: number; net: number }[];
  /** Operaciones cuyo riesgo superaba el límite vigente cuando se abrieron. */
  oversized: { id: string; symbol: string; risk: number; limit: number }[];
  /** Operaciones que se han podido comprobar, y las que no por faltar el riesgo o el límite de ese día. */
  checked: number;
  unknown: number;
}

/** Cada operación se juzga con su propio límite. El capital y la regla de hoy no intervienen. */
export function reviewPlan(all: readonly TradeLike[]): PlanReview {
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
  const checked = all.filter((t): t is TradeLike & { riskAmount: number; riskLimitAtOpen: number } => t.riskAmount !== null && t.riskLimitAtOpen !== null);
  return {
    onPlan: computeStats(closed.filter((t) => t.followedPlan)),
    offPlan: computeStats(closed.filter((t) => !t.followedPlan)),
    mistakes: [...mistakes].map(([name, e]) => ({ name, ...e })).sort((a, b) => a.net - b.net),
    oversized: checked.filter((t) => t.riskAmount > t.riskLimitAtOpen).map((t) => ({ id: t.id, symbol: t.symbol, risk: t.riskAmount, limit: t.riskLimitAtOpen })),
    checked: checked.length,
    unknown: all.length - checked.length,
  };
}
