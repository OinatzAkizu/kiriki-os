import 'server-only';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db, t } from '../db';
import { notFound } from '../errors';
import type { Ctx } from './activity';

export async function loadProjects(ctx: Pick<Ctx, 'userId'>) {
  const [projects, tasks, milestones] = await Promise.all([
    db.select().from(t.projects).where(eq(t.projects.userId, ctx.userId)).orderBy(asc(t.projects.name)),
    db.select().from(t.tasks).where(eq(t.tasks.userId, ctx.userId)).orderBy(asc(t.tasks.dueDate), desc(t.tasks.createdAt)),
    db.select().from(t.milestones).where(eq(t.milestones.userId, ctx.userId)).orderBy(asc(t.milestones.dueDate), asc(t.milestones.createdAt)),
  ]);
  const names = new Map(projects.map((p) => [p.id, p.name]));
  return {
    projects: projects.map((p) => {
      const mine = tasks.filter((k) => k.projectId === p.id);
      const versions = milestones.filter((m) => m.projectId === p.id);
      return {
        ...p, total: mine.length, done: mine.filter((k) => k.status === 'done').length,
        openBugs: mine.filter((k) => k.kind === 'bug' && k.status !== 'done').length,
        next: versions.find((m) => m.status === 'active') ?? versions.find((m) => m.status === 'planned') ?? null,
      };
    }),
    tasks: tasks.map((k) => ({ ...k, project: k.projectId ? (names.get(k.projectId) ?? null) : null })),
    milestones,
  };
}
export type ProjectsData = Awaited<ReturnType<typeof loadProjects>>;
export type ProjectRow = ProjectsData['projects'][number];
export type TaskRow = ProjectsData['tasks'][number];
export type MilestoneRow = ProjectsData['milestones'][number];

export async function loadProject(ctx: Pick<Ctx, 'userId'>, id: string) {
  const d = await loadProjects(ctx);
  const project = d.projects.find((p) => p.id === id);
  if (!project) throw notFound('Ese proyecto');
  const [activity, opportunities] = await Promise.all([
    db.select().from(t.activity).where(and(eq(t.activity.userId, ctx.userId), eq(t.activity.entityId, id))).orderBy(desc(t.activity.createdAt)).limit(10),
    db.select().from(t.opportunities).where(and(eq(t.opportunities.userId, ctx.userId), eq(t.opportunities.projectId, id))),
  ]);
  return { project, tasks: d.tasks.filter((k) => k.projectId === id), milestones: d.milestones.filter((m) => m.projectId === id), activity, opportunities };
}

const RANK: Record<string, number> = { high: 0, normal: 1, low: 2 };
/** Primero lo vencido, luego por prioridad y por fecha. */
export function prioritize<T extends { dueDate: string | null; priority: string }>(tasks: T[], today: string): T[] {
  const late = (k: T) => (k.dueDate && k.dueDate < today ? 0 : 1);
  return [...tasks].sort((a, b) => late(a) - late(b) || RANK[a.priority]! - RANK[b.priority]! || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
}
