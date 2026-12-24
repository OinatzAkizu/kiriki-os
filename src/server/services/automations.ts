import 'server-only';
import { and, desc, eq, isNotNull, lte } from 'drizzle-orm';
import { isAgentKey } from '@/domain/modules';
import type { ReportType, Schedule } from '@/domain/schedule';
import { advance, createRun } from '../agents/runtime';
import { ctxFor } from '../context';
import { db, t } from '../db';
import { AppError, notFound } from '../errors';
import { logActivity, SYSTEM, type Ctx } from './activity';
import { nextRun } from './records';
import { createReport } from './reports';

export type AutomationRow = typeof t.automations.$inferSelect;
export const listAutomations = (userId: string) => db.select().from(t.automations).where(eq(t.automations.userId, userId)).orderBy(desc(t.automations.enabled), t.automations.nextRunAt);

async function execute(ctx: Ctx, a: AutomationRow): Promise<{ reportId?: string; runId?: string }> {
  const mark = (lastStatus: string, lastError: string | null = null) => db.update(t.automations).set({ lastRunAt: new Date(), lastStatus, lastError }).where(eq(t.automations.id, a.id));
  try {
    if (a.kind === 'agent') {
      if (!a.agentKey || !isAgentKey(a.agentKey) || !a.prompt) throw new AppError(422, 'La automatización no tiene agente o instrucciones.');
      const runId = await createRun(ctx, { agentKey: a.agentKey, trigger: 'automation', input: a.prompt, automationId: a.id });
      await mark('running');
      advance(runId).catch((e: unknown) => console.error('[automatizaciones]', a.id, e));
      return { runId };
    }
    const reportId = await createReport(ctx, a.reportType as ReportType, a.id);
    await mark('done');
    return { reportId };
  } catch (e) {
    if (!(e instanceof AppError)) console.error('[automatizaciones]', a.id, e);
    const message = e instanceof AppError ? e.message : 'Ha fallado por un error interno.';
    await mark('failed', message);
    await logActivity(ctx, { action: 'fail', entity: 'automations', entityId: a.id, summary: `${a.name}: ${message}` });
    throw e instanceof AppError ? e : new AppError(500, message);
  }
}

/** Al terminar el agente, su respuesta se guarda como informe. */
export async function agentRunFinished(runId: string): Promise<void> {
  const run = await db.query.runs.findFirst({ where: eq(t.runs.id, runId) });
  if (!run?.automationId) return;
  const a = await db.query.automations.findFirst({ where: eq(t.automations.id, run.automationId) });
  const ctx = await ctxFor(run.userId, SYSTEM);
  if (run.status === 'done') {
    const title = a?.name ?? 'Tarea de agente';
    const [r] = await db.insert(t.reports).values({ userId: run.userId, type: 'agent', title, summary: run.output, blocks: [], automationId: run.automationId, runId }).returning({ id: t.reports.id });
    await logActivity(ctx, { action: 'create', entity: 'reports', entityId: r!.id, summary: title });
  }
  if (a) await db.update(t.automations).set({ lastStatus: run.status === 'done' ? 'done' : 'failed', lastError: run.status === 'done' ? null : (run.error ?? 'Se canceló.') }).where(eq(t.automations.id, a.id));
}

export async function runNow(ctx: Ctx, id: string) {
  const [a] = await db.select().from(t.automations).where(and(eq(t.automations.id, id), eq(t.automations.userId, ctx.userId)));
  if (!a) throw notFound('Esa automatización');
  return execute(ctx, a);
}

/**
 * Ejecuta lo que toca. La fecha siguiente se reserva en la misma transacción que bloquea la fila:
 * con varios procesos, cada cita se ejecuta una sola vez. Si el servidor estuvo apagado, se recupera una vez.
 */
export async function runDue(): Promise<number> {
  let n = 0;
  for (;;) {
    const claimed = await db.transaction(async (tx) => {
      const [row] = await tx.select({ a: t.automations, tz: t.users.timezone }).from(t.automations).innerJoin(t.users, eq(t.users.id, t.automations.userId))
        .where(and(eq(t.automations.enabled, true), isNotNull(t.automations.nextRunAt), lte(t.automations.nextRunAt, new Date())))
        .orderBy(t.automations.nextRunAt).limit(1).for('update', { of: t.automations, skipLocked: true });
      if (!row) return null;
      await tx.update(t.automations).set({ nextRunAt: nextRun(row.a as Schedule, row.tz) }).where(eq(t.automations.id, row.a.id));
      return row.a;
    });
    if (!claimed) return n;
    n += 1;
    await execute(await ctxFor(claimed.userId, SYSTEM), claimed).catch(() => {});
  }
}
