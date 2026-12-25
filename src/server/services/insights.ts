import 'server-only';
import { and, count, eq, gte, isNotNull, isNull, lt, lte, ne } from 'drizzle-orm';
import { agendaState, findConflicts } from '@/domain/agenda';
import { byCategory, cashFlow, expectedPayment, isRealised, occurrences } from '@/domain/finance';
import { round2, sum } from '@/domain/format';
import { buildDecisions, buildInsights, sortInsights, type Insight } from '@/domain/insights';
import { agentName } from '@/domain/modules';
import { computeStats, isClosed, reviewPlan } from '@/domain/trading';
import { addDays, addMonths, dayIn, diffDays, monthEnd, monthOf, monthStart } from '@/domain/time';
import { getTool } from '../agents/registry';
import { db, t } from '../db';
import type { Ctx } from './activity';
import { loadAgenda } from './agenda';
import { financeOverview, loadFinance, runForecast, type FinanceData } from './finance';
import { loadGoals, type GoalRow } from './goals';
import { matchIncome, matchName } from './refereeing';

export async function loadInsights(ctx: Ctx, preload?: { finance?: FinanceData; goals?: GoalRow[] }): Promise<Insight[]> {
  const today = dayIn(new Date(), ctx.tz);
  const u = ctx.userId;
  const finance = preload?.finance ?? (await loadFinance(ctx));
  const [goals, agenda, tasks, trades, opps, automations, dismissed, decisions] = await Promise.all([
    preload?.goals ?? loadGoals(ctx, finance),
    loadAgenda(ctx, today, addDays(today, 14)),
    db.select().from(t.tasks).where(and(eq(t.tasks.userId, u), ne(t.tasks.status, 'done'), lt(t.tasks.dueDate, today))).orderBy(t.tasks.dueDate),
    db.select().from(t.trades).where(eq(t.trades.userId, u)),
    db.select().from(t.opportunities).where(and(eq(t.opportunities.userId, u), isNotNull(t.opportunities.nextAction), lt(t.opportunities.nextActionDate, today))),
    db.select().from(t.automations).where(and(eq(t.automations.userId, u), eq(t.automations.lastStatus, 'failed'), eq(t.automations.enabled, true))),
    db.select({ key: t.alertDismissals.key }).from(t.alertDismissals).where(eq(t.alertDismissals.userId, u)),
    loadDecisions(ctx),
  ]);

  const month = monthOf(today);
  const past = cashFlow(finance.txs, addMonths(month, -1), 3, today).filter((f) => f.expense > 0);
  const overview = financeOverview(finance);
  const average = past.length ? round2(sum(past.map((f) => f.expense)) / past.length) : 0;
  const spikes = past.length < 2 ? [] : overview.categories.map((c) => ({
    category: c.category, amount: c.amount,
    average: round2(sum(past.map((f) => byCategory(finance.txs, 'expense', monthStart(f.month), monthEnd(f.month), today).find((x) => x.category === c.category)?.amount ?? 0)) / past.length),
  })).filter((c) => c.average > 0 && c.amount > c.average * 1.3 && c.amount - c.average > 25);

  const recent = trades.filter((x) => dayIn(x.openedAt, ctx.tz) >= addDays(today, -30));
  const plan = reviewPlan(recent);
  const off = recent.filter((x) => isClosed(x) && !x.followedPlan);

  const all = buildInsights({
    today, currency: ctx.currency,
    failedAutomations: automations.map((a) => ({ id: a.id, name: a.name, error: a.lastError, at: a.lastRunAt?.toISOString() ?? '' })),
    overdueTasks: tasks.map((x) => ({ id: x.id, title: x.title, dueDate: x.dueDate! })),
    conflicts: findConflicts(agenda.filter((i) => agendaState(i, new Date(), today) !== 'past')),
    expense: { month: overview.month.expense, average, months: past.length, monthKey: month },
    spikes,
    lowest: runForecast(finance).lowest,
    staleHoldings: finance.holdings.filter((h) => h.quantity > 0 && diffDays(h.priceDate, today) > 30).map((h) => ({ id: h.id, name: h.name, priceDate: h.priceDate })),
    detectedRecurring: overview.detected,
    oversizedTrades: plan.oversized.map((o) => ({ ...o, day: dayIn(recent.find((x) => x.id === o.id)!.openedAt, ctx.tz) })),
    offPlan: { count: off.length, total: recent.filter(isClosed).length, net: computeStats(off).net },
    goals: goals.filter((g) => g.status === 'active').map((g) => ({ id: g.id, title: g.title, ...g.progress })),
    overdueActions: opps.filter((o) => o.stage !== 'lost' && o.stage !== 'won').map((o) => ({ id: o.id, name: o.name, action: o.nextAction!, date: o.nextActionDate! })),
  });
  const hidden = new Set(dismissed.map((x) => x.key));
  return sortInsights([...decisions, ...all.filter((i) => !hidden.has(i.key))]);
}

/** Lo que espera una respuesta del usuario. Es ligera: el menú la consulta en cada carga. */
export async function loadDecisions(ctx: Ctx): Promise<Insight[]> {
  const today = dayIn(new Date(), ctx.tz);
  const u = ctx.userId;
  const [approvals, memories, planned, recurring, linked, matches, won, dismissed] = await Promise.all([
    db.select({ id: t.approvals.id, tool: t.approvals.tool, agentKey: t.approvals.agentKey }).from(t.approvals).where(and(eq(t.approvals.userId, u), eq(t.approvals.status, 'pending'))).orderBy(t.approvals.createdAt),
    db.select({ n: count() }).from(t.memories).where(and(eq(t.memories.userId, u), eq(t.memories.status, 'unverified'))),
    db.select().from(t.transactions).where(and(eq(t.transactions.userId, u), eq(t.transactions.status, 'planned'), lte(t.transactions.date, today))).orderBy(t.transactions.date),
    db.select().from(t.recurring).where(and(eq(t.recurring.userId, u), eq(t.recurring.active, true))),
    db.select().from(t.transactions).where(and(eq(t.transactions.userId, u), gte(t.transactions.date, monthStart(addMonths(monthOf(today), -1))))),
    db.select().from(t.matches).where(and(eq(t.matches.userId, u), ne(t.matches.status, 'cancelled'), isNull(t.matches.paidAt), lt(t.matches.startsAt, new Date()))).orderBy(t.matches.startsAt),
    db.select().from(t.opportunities).where(and(eq(t.opportunities.userId, u), eq(t.opportunities.stage, 'won'), isNull(t.opportunities.paidAt), lt(t.opportunities.expectedDate, today))),
    db.select({ key: t.alertDismissals.key }).from(t.alertDismissals).where(eq(t.alertDismissals.userId, u)),
  ]);
  const free = linked.filter((x) => !x.recurringId && x.sourceModule === 'manual' && isRealised(x, today));
  const all = buildDecisions({
    today, currency: ctx.currency,
    approvals: approvals.map((a) => ({ id: a.id, label: getTool(a.tool)?.label ?? a.tool, agent: agentName(a.agentKey) })),
    unverifiedMemories: memories[0]?.n ?? 0,
    planned: planned.map((p) => ({ id: p.id, label: p.description ?? p.category, kind: p.kind, amount: p.amount, date: p.date })),
    fixed: occurrences(recurring, linked, today, monthOf(today), 1).filter((o) => o.state === 'overdue').map((o) => {
      const match = free.find((x) => x.kind === o.kind && Math.abs(x.amount - o.amount) <= o.amount * 0.01 && Math.abs(diffDays(x.date, o.date)) <= 15);
      return { id: o.recurringId, name: o.name, kind: o.kind, amount: o.amount, category: recurring.find((r) => r.id === o.recurringId)!.category, date: o.date, match: match && { id: match.id, label: match.description ?? match.category, date: match.date } };
    }),
    receivables: [
      ...matches.filter((m) => m.status === 'done' && m.fee + m.travelAmount > 0).map((m) => ({ id: m.id, label: matchName(m), amount: matchIncome(m), date: m.paymentDueOn ?? expectedPayment(dayIn(m.startsAt, ctx.tz)), module: 'refereeing' as const })).filter((r) => r.date < today),
      ...won.filter((o) => o.value).map((o) => ({ id: o.id, label: o.name, amount: o.value!, date: o.expectedDate!, module: 'business' as const })),
    ],
    matches: matches.filter((m) => m.status === 'scheduled' && m.startsAt.getTime() < Date.now() - 3 * 3_600_000).map((m) => ({ id: m.id, name: matchName(m), day: dayIn(m.startsAt, ctx.tz) })),
  });
  const hidden = new Set(dismissed.map((x) => x.key));
  return all.filter((i) => i.locked || !hidden.has(i.key));
}
