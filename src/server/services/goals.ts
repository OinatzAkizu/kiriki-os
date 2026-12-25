import 'server-only';
import { asc, eq } from 'drizzle-orm';
import { isRealised } from '@/domain/finance';
import { round2, sum } from '@/domain/format';
import { progressOf, type GoalProgress } from '@/domain/goals';
import { netPnl, rOf } from '@/domain/trading';
import { addDays, dayIn, weekStart } from '@/domain/time';
import { db, t } from '../db';
import type { Ctx } from './activity';
import { loadFinance, type FinanceData } from './finance';

export type GoalRow = typeof t.goals.$inferSelect & { progress: GoalProgress };

/** Las métricas conectadas se leen de su módulo en el momento: nunca se copian. */
export async function loadGoals(ctx: Ctx, finance?: FinanceData): Promise<GoalRow[]> {
  const goals = await db.select().from(t.goals).where(eq(t.goals.userId, ctx.userId)).orderBy(asc(t.goals.dueDate));
  if (!goals.length) return [];
  const today = dayIn(new Date(), ctx.tz);
  const [fin, matches, trades, tasks] = await Promise.all([
    finance ?? loadFinance(ctx),
    db.select().from(t.matches).where(eq(t.matches.userId, ctx.userId)),
    db.select().from(t.trades).where(eq(t.trades.userId, ctx.userId)),
    db.select({ completedAt: t.tasks.completedAt }).from(t.tasks).where(eq(t.tasks.userId, ctx.userId)),
  ]);
  const since = (d: Date | null, from: string) => d !== null && dayIn(d, ctx.tz) >= from;

  const current = (g: typeof t.goals.$inferSelect): number => {
    const ledger = (module: string) => sum(fin.txs.filter((x) => x.sourceModule === module && x.kind === 'income' && x.date >= g.startDate && isRealised(x, today)).map((x) => x.amount));
    const closed = () => trades.filter((x) => since(x.closedAt, g.startDate));
    switch (g.metric) {
      case 'net_worth': return fin.netWorth;
      case 'liquid': return fin.liquid;
      case 'account_balance': return fin.accounts.find((a) => a.id === g.accountId)?.balance ?? 0;
      case 'referee_income': return g.startValue + ledger('refereeing');
      case 'business_won': return g.startValue + ledger('business');
      case 'matches_done': return g.startValue + matches.filter((m) => m.status === 'done' && since(m.startsAt, g.startDate)).length;
      case 'trading_net': return g.startValue + sum(closed().map((x) => netPnl(x) ?? 0));
      case 'trading_r': return round2(g.startValue + closed().reduce((a, x) => a + (rOf(x) ?? 0), 0));
      case 'tasks_done': return g.startValue + tasks.filter((x) => since(x.completedAt, g.startDate)).length;
      default: return g.currentValue;
    }
  };
  return goals.map((g) => ({ ...g, progress: progressOf(g, current(g), today) }));
}

export async function loadHabits(ctx: Ctx) {
  const today = dayIn(new Date(), ctx.tz);
  const [habits, logs] = await Promise.all([
    db.select().from(t.habits).where(eq(t.habits.userId, ctx.userId)).orderBy(asc(t.habits.createdAt)),
    db.select().from(t.habitLogs).where(eq(t.habitLogs.userId, ctx.userId)),
  ]);
  const monday = weekStart(today);
  return habits.map((h) => {
    const days = new Set(logs.filter((l) => l.habitId === h.id).map((l) => l.date));
    const inWeek = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => days.has(d)).length;
    // Semanas seguidas cumpliendo; la actual solo suma si ya está cumplida.
    let streak = inWeek(monday) >= h.weeklyTarget ? 1 : 0;
    for (let w = addDays(monday, -7); inWeek(w) >= h.weeklyTarget; w = addDays(w, -7)) streak += 1;
    return { ...h, days: [...days], thisWeek: inWeek(monday), streak };
  });
}
export type HabitRow = Awaited<ReturnType<typeof loadHabits>>[number];
