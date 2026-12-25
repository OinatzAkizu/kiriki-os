import 'server-only';
import { and, eq, gt, gte, isNotNull, lt, lte, ne, or } from 'drizzle-orm';
import { sortAgenda, type AgendaItem } from '@/domain/agenda';
import { MATCH_STATUS } from '@/domain/entities';
import { addDays, dayIn, formatDay, timeIn, zonedToDate, type Day } from '@/domain/time';
import { db, t } from '../db';
import type { Ctx } from './activity';

/** Agenda única: reúne lo que tiene fecha en cualquier módulo, sin copiarlo. */
export async function loadAgenda(ctx: Ctx, from: Day, to: Day): Promise<AgendaItem[]> {
  const start = zonedToDate(`${from}T00:00`, ctx.tz);
  const end = zonedToDate(`${addDays(to, 1)}T00:00`, ctx.tz);
  const u = ctx.userId;
  const [events, matches, tasks, goals, milestones, opps] = await Promise.all([
    db.select().from(t.events).where(and(eq(t.events.userId, u), lt(t.events.startsAt, end), or(gte(t.events.startsAt, start), gt(t.events.endsAt, start)))),
    db.select().from(t.matches).where(and(eq(t.matches.userId, u), ne(t.matches.status, 'cancelled'), gte(t.matches.startsAt, start), lt(t.matches.startsAt, end))),
    db.select().from(t.tasks).where(and(eq(t.tasks.userId, u), gte(t.tasks.dueDate, from), lte(t.tasks.dueDate, to))),
    db.select().from(t.goals).where(and(eq(t.goals.userId, u), eq(t.goals.status, 'active'), gte(t.goals.dueDate, from), lte(t.goals.dueDate, to))),
    db.select({ m: t.milestones, project: t.projects.name }).from(t.milestones).innerJoin(t.projects, eq(t.projects.id, t.milestones.projectId))
      .where(and(eq(t.milestones.userId, u), isNotNull(t.milestones.dueDate), gte(t.milestones.dueDate, from), lte(t.milestones.dueDate, to))),
    db.select().from(t.opportunities).where(and(eq(t.opportunities.userId, u), isNotNull(t.opportunities.nextAction), gte(t.opportunities.nextActionDate, from), lte(t.opportunities.nextActionDate, to))),
  ]);
  return sortAgenda([
    ...events.map((e): AgendaItem => {
      const day = dayIn(e.startsAt, ctx.tz);
      const base = { id: e.id, source: 'event' as const, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt ?? undefined, href: `/calendario?abrir=${e.id}` };
      // Lo que empezó antes y sigue en marcha también ocupa este periodo.
      if (day < from) return { ...base, day: from, continues: true, detail: [`Desde el ${formatDay(day, 'short')}`, e.location].filter(Boolean).join(', ') };
      return { ...base, detail: e.location ?? undefined, day, time: timeIn(e.startsAt, ctx.tz) };
    }),
    ...matches.map((m): AgendaItem => ({
      id: m.id, source: 'match', title: `${m.homeTeam} – ${m.awayTeam}`,
      detail: [m.role, m.venue, m.status === 'done' ? MATCH_STATUS.done : null].filter(Boolean).join(', '),
      day: dayIn(m.startsAt, ctx.tz), time: timeIn(m.startsAt, ctx.tz), startsAt: m.startsAt, href: `/arbitraje?abrir=${m.id}`, done: m.status === 'done',
    })),
    ...tasks.map((k): AgendaItem => ({
      id: k.id, source: 'task', title: k.title, day: k.dueDate!, href: `/proyectos?vista=tareas&abrir=${k.id}`, done: k.status === 'done',
    })),
    ...goals.map((g): AgendaItem => ({ id: g.id, source: 'goal', title: `Fin de plazo: ${g.title}`, day: g.dueDate!, href: `/objetivos?abrir=${g.id}` })),
    ...milestones.map(({ m, project }): AgendaItem => ({
      id: m.id, source: 'milestone', title: `${project} ${m.version ?? m.title}`, detail: 'Entrega prevista', day: m.dueDate!,
      href: `/proyectos/${m.projectId}`, done: m.status === 'done',
    })),
    ...opps.filter((o) => o.stage !== 'lost').map((o): AgendaItem => ({
      id: o.id, source: 'opportunity', title: o.nextAction!, detail: o.name, day: o.nextActionDate!, href: `/negocios?abrir=${o.id}`,
    })),
  ]);
}
