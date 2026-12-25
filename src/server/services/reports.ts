import 'server-only';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { Block } from '@/domain/blocks';
import { flowBetween } from '@/domain/finance';
import { money, plural } from '@/domain/format';
import { REPORT_TYPES, type ReportType } from '@/domain/schedule';
import { addDays, addMonths, dayIn, formatDay, formatMonth, monthEnd, monthOf } from '@/domain/time';
import { computeStats } from '@/domain/trading';
import { getTool } from '../agents/registry';
import { db, t } from '../db';
import { AppError, notFound } from '../errors';
import { logActivity, type Ctx } from './activity';
import { loadAgenda } from './agenda';
import { financeOverview, loadFinance } from './finance';
import { loadGoals } from './goals';
import { loadInsights } from './insights';
import { loadProjects, prioritize } from './projects';
import { loadRefereeing } from './refereeing';
import { loadTrading } from './trading';

/** Los informes reutilizan las consultas de los agentes: mismos datos, mismos cálculos. */
async function query(ctx: Ctx, name: string, input: Record<string, unknown> = {}): Promise<{ summary: string; blocks: Block[] }> {
  const tool = getTool(name);
  if (tool?.risk !== 'read') throw new AppError(404, 'Esa consulta no existe.');
  const out = await tool.run({ ...ctx, userTexts: [] }, tool.schema.parse(input) as never);
  return { summary: out.summary, blocks: out.blocks ?? [] };
}

type Draft = { title: string; summary: string; blocks: Block[] };

async function build(ctx: Ctx, type: ReportType): Promise<Draft> {
  const now = new Date();
  const today = dayIn(now, ctx.tz);
  const m = (v: number, signed = false) => money(v, ctx.currency, { signed });

  if (type === 'daily') {
    const [alerts, agenda, { tasks }] = await Promise.all([query(ctx, 'operations_overview'), query(ctx, 'agenda', { from: today, to: addDays(today, 1) }), loadProjects(ctx)]);
    const top = prioritize(tasks.filter((k) => k.status !== 'done'), today).slice(0, 5);
    return {
      title: `Briefing del ${formatDay(today, 'long')}`,
      summary: `${agenda.summary} entre hoy y mañana. ${alerts.summary}. ${plural(tasks.filter((k) => k.status !== 'done').length, 'tarea pendiente', 'tareas pendientes')}.`,
      blocks: [...agenda.blocks, ...alerts.blocks, { type: 'list', title: 'Empieza por aquí', href: '/proyectos?vista=tareas', items: top.map((k) => ({ text: k.title, detail: [k.project, k.dueDate && formatDay(k.dueDate, 'short')].filter(Boolean).join(', ') || undefined, tone: k.dueDate && k.dueDate < today ? 'neg' as const : undefined, href: `/proyectos?vista=tareas&abrir=${k.id}` })) }],
    };
  }

  if (type === 'weekly') {
    const from = addDays(today, -6);
    const inWeek = (d: Date | null) => d !== null && dayIn(d, ctx.tz) >= from && dayIn(d, ctx.tz) <= today;
    const [fin, trading, ref, projects] = await Promise.all([loadFinance(ctx), loadTrading(ctx), loadRefereeing(ctx), loadProjects(ctx)]);
    const [goals, insights, next] = await Promise.all([loadGoals(ctx, fin), loadInsights(ctx, { finance: fin }), loadAgenda(ctx, addDays(today, 1), addDays(today, 7))]);
    const flow = flowBetween(fin.txs, from, today, today);
    const s = computeStats(trading.trades.filter((x) => inWeek(x.closedAt)));
    const done = projects.tasks.filter((k) => inWeek(k.completedAt));
    const played = ref.done.filter((x) => inWeek(x.startsAt));
    const behind = goals.filter((g) => g.status === 'active' && ['behind', 'overdue'].includes(g.progress.pace));
    const plan = prioritize(projects.tasks.filter((k) => k.status !== 'done'), today).slice(0, 7);
    return {
      title: `Semana del ${formatDay(from, 'short')} al ${formatDay(today, 'short')}`,
      summary: `Ahorro de ${m(flow.net, true)}, trading ${m(s.net, true)}, ${plural(played.length, 'partido arbitrado', 'partidos arbitrados')} y ${plural(done.length, 'tarea completada', 'tareas completadas')}. ${behind.length ? `${plural(behind.length, 'objetivo va', 'objetivos van')} por detrás.` : 'Ningún objetivo va por detrás.'}`,
      blocks: [
        { type: 'metrics', title: 'La semana en cifras', items: [
          { label: 'Ingresos', value: flow.income, format: 'money' }, { label: 'Gastos', value: flow.expense, format: 'money' },
          { label: 'Trading', value: s.net, format: 'moneySigned', note: plural(s.count, 'operación', 'operaciones') }, { label: 'Partidos', value: played.length, format: 'number' }, { label: 'Tareas hechas', value: done.length, format: 'number' },
        ] },
        ...(await query(ctx, 'goals_overview')).blocks,
        { type: 'list', title: 'Prioridades para la próxima semana', href: '/proyectos?vista=tareas', items: plan.map((k) => ({ text: k.title, detail: [k.project, k.dueDate && formatDay(k.dueDate, 'short')].filter(Boolean).join(', ') || undefined, href: `/proyectos?vista=tareas&abrir=${k.id}` })) },
        { type: 'list', title: 'Ya en la agenda', href: '/calendario', items: next.filter((x) => x.source !== 'task').map((x) => ({ text: x.title, detail: [formatDay(x.day, 'long'), x.time].filter(Boolean).join(', '), href: x.href })) },
        { type: 'list', title: 'Conviene resolver', items: insights.filter((x) => x.severity !== 'info').slice(0, 6).map((x) => ({ text: x.title, detail: x.detail, tone: x.severity === 'critical' ? 'neg' as const : 'warn' as const, href: x.href })) },
      ],
    };
  }

  if (type === 'finance') {
    // El día 1 interesa el mes que acaba de cerrar.
    const month = Number(today.slice(8)) <= 5 ? addMonths(monthOf(today), -1) : monthOf(today);
    const fin = await loadFinance(ctx);
    const flow = financeOverview(fin).flow.find((f) => f.month === month);
    const parts = await Promise.all([query(ctx, 'finance_overview'), query(ctx, 'month_comparison', { month }), query(ctx, 'cash_flow', { months: 6 }), query(ctx, 'simulate_forecast', { months: 6 }), query(ctx, 'detect_recurring')]);
    return {
      title: `Informe financiero de ${formatMonth(month)}`,
      summary: `Patrimonio de ${m(fin.netWorth)}. En ${formatMonth(month)}: ingresos ${m(flow?.income ?? 0)}, gastos ${m(flow?.expense ?? 0)}, ahorro ${m(flow?.net ?? 0, true)}${monthEnd(month) > today ? ' hasta hoy' : ''}.`,
      blocks: parts.flatMap((p) => p.blocks),
    };
  }

  if (type === 'trading') {
    const from = addDays(today, -29);
    const parts = await Promise.all([query(ctx, 'trading_stats', { from }), query(ctx, 'compare_periods', { grain: 'week', count: 6 }), query(ctx, 'trading_by_instrument', { from }), query(ctx, 'plan_review', { from }), query(ctx, 'compare_benchmarks', { from })]);
    return { title: `Trading, últimos 30 días`, summary: `${parts[0]!.summary}. ${parts[3]!.summary}.`, blocks: parts.flatMap((p) => p.blocks) };
  }

  const p = await query(ctx, type === 'goals' ? 'goals_overview' : 'projects_overview');
  return { title: `${REPORT_TYPES[type]}, ${formatDay(today)}`, summary: `${p.summary}.`, blocks: p.blocks };
}

export async function createReport(ctx: Ctx, type: ReportType, o: { automationId?: string; dedupeKey?: string } = {}): Promise<string> {
  const existing = async () => (o.dedupeKey ? (await db.select({ id: t.reports.id }).from(t.reports).where(and(eq(t.reports.userId, ctx.userId), eq(t.reports.dedupeKey, o.dedupeKey))))[0]?.id : undefined);
  const done = await existing();
  if (done) return done;
  const draft = await build(ctx, type);
  const blocks = draft.blocks.filter((b) => !((b.type === 'list' && !b.items.length) || (b.type === 'table' && !b.rows.length) || (b.type === 'bars' && !b.bars.length) || (b.type === 'line' && b.points.length < 2)));
  const [row] = await db.insert(t.reports).values({ userId: ctx.userId, type, title: draft.title, summary: draft.summary, blocks, ...o })
    .onConflictDoNothing({ target: [t.reports.userId, t.reports.dedupeKey] }).returning({ id: t.reports.id });
  if (!row) return (await existing())!;
  await logActivity(ctx, { action: 'create', entity: 'reports', entityId: row.id, summary: draft.title });
  return row.id;
}

export const listReports = (userId: string, limit = 50) =>
  db.select({ id: t.reports.id, type: t.reports.type, title: t.reports.title, summary: t.reports.summary, readAt: t.reports.readAt, createdAt: t.reports.createdAt, automationId: t.reports.automationId })
    .from(t.reports).where(eq(t.reports.userId, userId)).orderBy(desc(t.reports.createdAt)).limit(limit);
export type ReportRow = Awaited<ReturnType<typeof listReports>>[number];

export async function openReport(userId: string, id: string) {
  const mine = and(eq(t.reports.id, id), eq(t.reports.userId, userId));
  const [row] = await db.select().from(t.reports).where(mine);
  if (!row) throw notFound('Ese informe');
  if (!row.readAt) await db.update(t.reports).set({ readAt: new Date() }).where(and(mine, isNull(t.reports.readAt)));
  return row;
}
export async function deleteReport(ctx: Ctx, id: string): Promise<void> {
  const [row] = await db.delete(t.reports).where(and(eq(t.reports.id, id), eq(t.reports.userId, ctx.userId))).returning({ title: t.reports.title });
  if (!row) throw notFound('Ese informe');
  await logActivity(ctx, { action: 'delete', entity: 'reports', summary: row.title });
}
export { query as directQuery };
