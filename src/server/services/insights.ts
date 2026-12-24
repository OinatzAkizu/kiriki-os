import 'server-only';
import { and, count, eq, isNotNull, lt, ne } from 'drizzle-orm';
import { findConflicts } from '@/domain/agenda';
import { cashFlow, byCategory } from '@/domain/finance';
import { round2, sum } from '@/domain/format';
import { buildInsights, type Insight } from '@/domain/insights';
import { computeStats, isClosed, reviewPlan } from '@/domain/trading';
import { addDays, addMonths, dayIn, diffDays, monthOf } from '@/domain/time';
import { db, t } from '../db';
import type { Ctx } from './activity';
import { loadAgenda } from './agenda';
import { financeOverview, loadFinance, runForecast, type FinanceData } from './finance';
import { loadGoals, type GoalRow } from './goals';

export async function loadInsights(ctx: Ctx, preload?: { finance?: FinanceData; goals?: GoalRow[] }): Promise<Insight[]> {
  const today = dayIn(new Date(), ctx.tz);
  const u = ctx.userId;
  const finance = preload?.finance ?? (await loadFinance(ctx));
  const [goals, agenda, tasks, matches, trades, opps, approvals, memories, automations, dismissed, user] = await Promise.all([
    preload?.goals ?? loadGoals(ctx, finance),
    loadAgenda(ctx, today, addDays(today, 14)),
    db.select().from(t.tasks).where(and(eq(t.tasks.userId, u), ne(t.tasks.status, 'done'), lt(t.tasks.dueDate, today))).orderBy(t.tasks.dueDate),
    db.select().from(t.matches).where(and(eq(t.matches.userId, u), ne(t.matches.status, 'cancelled'))).orderBy(t.matches.startsAt),
    db.select().from(t.trades).where(eq(t.trades.userId, u)),
    db.select().from(t.opportunities).where(and(eq(t.opportunities.userId, u), isNotNull(t.opportunities.nextAction), lt(t.opportunities.nextActionDate, today))),
    db.select({ n: count() }).from(t.approvals).where(and(eq(t.approvals.userId, u), eq(t.approvals.status, 'pending'))),
    db.select({ n: count() }).from(t.memories).where(and(eq(t.memories.userId, u), eq(t.memories.status, 'unverified'))),
    db.select().from(t.automations).where(and(eq(t.automations.userId, u), eq(t.automations.lastStatus, 'failed'), eq(t.automations.enabled, true))),
    db.select({ key: t.alertDismissals.key }).from(t.alertDismissals).where(eq(t.alertDismissals.userId, u)),
    db.query.users.findFirst({ where: eq(t.users.id, u), columns: { preferences: true } }),
  ]);

  const month = monthOf(today);
  const past = cashFlow(finance.txs, addMonths(month, -1), 3).filter((f) => f.expense > 0);
  const overview = financeOverview(finance);
  const average = past.length ? round2(sum(past.map((f) => f.expense)) / past.length) : 0;
  const spikes = past.length < 2 ? [] : overview.categories.map((c) => ({
    category: c.category, amount: c.amount,
    average: round2(sum(past.map((f) => byCategory(finance.txs, 'expense', f.month).find((x) => x.category === c.category)?.amount ?? 0)) / past.length),
  })).filter((c) => c.average > 0 && c.amount > c.average * 1.3 && c.amount - c.average > 25);

  const recent = trades.filter((x) => dayIn(x.openedAt, ctx.tz) >= addDays(today, -30));
  const plan = reviewPlan(recent, user?.preferences.tradingCapital, user?.preferences.maxRiskPercent);
  const off = recent.filter((x) => isClosed(x) && !x.followedPlan);
  const matchName = (m: (typeof matches)[number]) => `${m.homeTeam} – ${m.awayTeam}`;

  const all = buildInsights({
    today, currency: ctx.currency,
    pendingApprovals: approvals[0]?.n ?? 0,
    unverifiedMemories: memories[0]?.n ?? 0,
    failedAutomations: automations.map((a) => ({ id: a.id, name: a.name, error: a.lastError, at: a.lastRunAt?.toISOString() ?? '' })),
    overdueTasks: tasks.map((x) => ({ id: x.id, title: x.title, dueDate: x.dueDate! })),
    conflicts: findConflicts(agenda),
    unpaidMatches: matches.filter((m) => m.status === 'done' && !m.paidAt && m.fee + m.travelAmount > 0).map((m) => ({ id: m.id, name: matchName(m), day: dayIn(m.startsAt, ctx.tz), amount: round2(m.fee + m.travelAmount) })),
    unreviewedMatches: matches.filter((m) => m.status === 'scheduled' && m.startsAt.getTime() < Date.now() - 3 * 3_600_000).map((m) => ({ id: m.id, name: matchName(m), day: dayIn(m.startsAt, ctx.tz) })),
    expense: { month: overview.month.expense, average, months: past.length, monthKey: month },
    spikes,
    forecast: runForecast(finance).months.map((f) => ({ month: f.month, balance: f.balance })),
    staleHoldings: finance.holdings.filter((h) => h.quantity > 0 && diffDays(h.priceDate, today) > 30).map((h) => ({ id: h.id, name: h.name, priceDate: h.priceDate })),
    detectedRecurring: overview.detected,
    oversizedTrades: plan.oversized.map((o) => ({ ...o, day: dayIn(recent.find((x) => x.id === o.id)!.openedAt, ctx.tz) })),
    offPlan: { count: off.length, total: recent.filter(isClosed).length, net: computeStats(off).net },
    goals: goals.filter((g) => g.status === 'active').map((g) => ({ id: g.id, title: g.title, ...g.progress })),
    overdueActions: opps.filter((o) => o.stage !== 'lost' && o.stage !== 'won').map((o) => ({ id: o.id, name: o.name, action: o.nextAction!, date: o.nextActionDate! })),
  });
  const hidden = new Set(dismissed.map((x) => x.key));
  return all.filter((i) => !hidden.has(i.key));
}
