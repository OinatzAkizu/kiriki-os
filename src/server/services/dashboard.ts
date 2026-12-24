import 'server-only';
import { and, desc, eq } from 'drizzle-orm';
import { findConflicts } from '@/domain/agenda';
import { byPeriod, computeStats } from '@/domain/trading';
import { addDays, addMonths, dayIn, monthOf } from '@/domain/time';
import { db, t } from '../db';
import type { Ctx } from './activity';
import { loadAgenda } from './agenda';
import { listAutomations } from './automations';
import { financeOverview, loadFinance, runForecast, worthSeries } from './finance';
import { loadGoals } from './goals';
import { loadInsights } from './insights';
import { loadProjects, prioritize } from './projects';
import { recentRuns } from './runs';
import { loadTrading } from './trading';

export async function loadDashboard(ctx: Ctx) {
  const today = dayIn(new Date(), ctx.tz);
  const finance = await loadFinance(ctx);
  const [goals, agenda, trading, projects, runs, automations, activity, reports] = await Promise.all([
    loadGoals(ctx, finance), loadAgenda(ctx, today, addDays(today, 14)), loadTrading(ctx), loadProjects(ctx),
    recentRuns(ctx.userId, { limit: 6, roots: true }), listAutomations(ctx.userId),
    db.select().from(t.activity).where(eq(t.activity.userId, ctx.userId)).orderBy(desc(t.activity.createdAt)).limit(7),
    db.select({ id: t.reports.id, title: t.reports.title, summary: t.reports.summary, createdAt: t.reports.createdAt, readAt: t.reports.readAt }).from(t.reports)
      .where(and(eq(t.reports.userId, ctx.userId))).orderBy(desc(t.reports.createdAt)).limit(1),
  ]);
  const insights = await loadInsights(ctx, { finance, goals });
  const month = monthOf(today);
  const inMonth = trading.trades.filter((x) => x.closedAt && monthOf(dayIn(x.closedAt, ctx.tz)) === month);
  const open = projects.tasks.filter((k) => k.status !== 'done');
  return {
    today, finance, overview: financeOverview(finance), forecast: runForecast(finance, 6), worth: worthSeries(finance, `${addMonths(month, -11)}-01`),
    goals: goals.filter((g) => g.status === 'active'), agenda, conflicts: findConflicts(agenda),
    trading: { month: computeStats(inMonth), byWeek: byPeriod(trading.trades, 'week', ctx.tz).slice(-8), any: trading.trades.length > 0, capital: trading.capital },
    projects: projects.projects.filter((p) => p.status === 'active'), tasks: prioritize(open, today), runs, activity, insights,
    automationsToday: automations.filter((a) => a.enabled && a.nextRunAt && dayIn(a.nextRunAt, ctx.tz) === today),
    nextAutomation: automations.find((a) => a.enabled && a.nextRunAt) ?? null,
    report: reports[0] ?? null,
    empty: !finance.accounts.length && !finance.holdings.length && !trading.trades.length && !projects.projects.length && !agenda.length && !open.length && !goals.length,
  };
}
export type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;
