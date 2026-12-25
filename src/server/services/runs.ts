import 'server-only';
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { Block } from '@/domain/blocks';
import { agentName } from '@/domain/modules';
import { toolLabel } from '../agents/registry';
import { treeIds } from '../agents/runtime';
import { db, t } from '../db';
import { notFound } from '../errors';

export interface ApprovalView { id: string; agentKey: string; tool: string; label: string; summary: string; reason: string; status: string; runId: string; createdAt: string }
export interface StepView {
  id: string; kind: string; name: string; label: string; summary: string | null; status: string; error: string | null;
  blocks: Block[]; childRunId: string | null; approval: ApprovalView | null; input: unknown; startedAt: string; finishedAt: string | null;
}
export interface RunView {
  id: string; parentRunId: string | null; agentKey: string; trigger: string; status: string; input: string; output: string; error: string | null;
  provider: string | null; model: string | null; inputTokens: number; outputTokens: number; tainted: boolean;
  createdAt: string; finishedAt: string | null; steps: StepView[]; children: RunView[];
}

const iso = (d: Date | null) => d?.toISOString() ?? null;
export const approvalView = (a: typeof t.approvals.$inferSelect): ApprovalView => ({
  id: a.id, agentKey: a.agentKey, tool: a.tool, label: toolLabel(a.tool), summary: a.summary, reason: a.reason, status: a.status, runId: a.runId, createdAt: a.createdAt.toISOString(),
});

/** Varios árboles de una vez: una página de conversación no hace una consulta por mensaje. */
export async function loadRuns(userId: string, rootIds: string[]): Promise<Map<string, RunView>> {
  const ids = await treeIds(userId, rootIds);
  if (!ids.length) return new Map();
  const [runs, steps, approvals] = await Promise.all([
    db.select().from(t.runs).where(inArray(t.runs.id, ids)).orderBy(asc(t.runs.createdAt)),
    db.select().from(t.runSteps).where(inArray(t.runSteps.runId, ids)).orderBy(asc(t.runSteps.createdAt)),
    db.select().from(t.approvals).where(inArray(t.approvals.runId, ids)).orderBy(desc(t.approvals.createdAt)),
  ]);
  const order = (childId: string) => steps.findIndex((s) => s.childRunId === childId);
  const view = (r: (typeof runs)[number]): RunView => ({
    id: r.id, parentRunId: r.parentRunId, agentKey: r.agentKey, trigger: r.trigger, status: r.status, input: r.input, output: r.output, error: r.error,
    provider: r.provider, model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, tainted: r.state?.tainted ?? false,
    createdAt: r.createdAt.toISOString(), finishedAt: iso(r.finishedAt),
    steps: steps.filter((s) => s.runId === r.id).map((s) => {
      const a = approvals.find((x) => x.stepId === s.id);
      return { id: s.id, kind: s.kind, name: s.name, label: s.kind === 'delegate' ? `Delegar en ${agentName(String((s.input as { agent?: string } | null)?.agent))}` : toolLabel(s.name), summary: s.summary, status: s.status, error: s.error, blocks: s.blocks, childRunId: s.childRunId, approval: a ? approvalView(a) : null, input: s.input, startedAt: s.createdAt.toISOString(), finishedAt: iso(s.finishedAt) };
    }),
    children: runs.filter((c) => c.parentRunId === r.id).sort((a, b) => order(a.id) - order(b.id)).map(view),
  });
  const roots = new Set(rootIds);
  return new Map(runs.filter((r) => roots.has(r.id)).map((r) => [r.id, view(r)]));
}
export async function loadRun(userId: string, id: string): Promise<RunView> {
  const run = (await loadRuns(userId, [id])).get(id);
  if (!run) throw notFound('Esa ejecución');
  return run;
}

export const pendingApprovals = async (userId: string): Promise<ApprovalView[]> =>
  (await db.select().from(t.approvals).where(and(eq(t.approvals.userId, userId), eq(t.approvals.status, 'pending'))).orderBy(asc(t.approvals.createdAt))).map(approvalView);

export const recentRuns = (userId: string, o: { agentKey?: string; limit?: number; roots?: boolean } = {}) =>
  db.select({
    id: t.runs.id, agentKey: t.runs.agentKey, trigger: t.runs.trigger, status: t.runs.status, input: t.runs.input, error: t.runs.error, parentRunId: t.runs.parentRunId,
    conversationId: t.runs.conversationId, createdAt: t.runs.createdAt, finishedAt: t.runs.finishedAt, tokens: t.runs.outputTokens,
  }).from(t.runs).where(and(eq(t.runs.userId, userId), o.agentKey ? eq(t.runs.agentKey, o.agentKey) : undefined, o.roots ? isNull(t.runs.parentRunId) : undefined))
    .orderBy(desc(t.runs.createdAt)).limit(o.limit ?? 30);
export type RunSummary = Awaited<ReturnType<typeof recentRuns>>[number];
