import 'server-only';
import { and, desc, eq, inArray, isNotNull, isNull, lt, lte, sql } from 'drizzle-orm';
import { isAgentKey } from '@/domain/modules';
import type { ReportType, Schedule } from '@/domain/schedule';
import { ACTIVE, createRun, isUnique, kick } from '../agents/runtime';
import { ctxFor } from '../context';
import { db, t } from '../db';
import { AppError, notFound } from '../errors';
import { logActivity, SYSTEM, type Ctx } from './activity';
import { notify } from './push';
import { nextRun } from './records';
import { createReport } from './reports';

export type AutomationRow = typeof t.automations.$inferSelect;
export const listAutomations = (userId: string) => db.select().from(t.automations).where(eq(t.automations.userId, userId)).orderBy(desc(t.automations.enabled), t.automations.nextRunAt);

/** Una cita que tarda más que esto en resolverse es de un proceso que ya no existe. */
const CLAIM_STALE = 3 * 60_000;
const MAX_ATTEMPTS = 3;

/** La cita identifica lo que genera: repetirla tras un corte no crea otro informe ni otra ejecución. */
const slotKey = (a: Pick<AutomationRow, 'id' | 'claimedSlot'>) => `auto:${a.id}:${a.claimedSlot!.toISOString()}`;

/** Ejecuta la cita reclamada y la libera al terminar, salga bien o mal. */
async function execute(ctx: Ctx, a: AutomationRow): Promise<{ reportId?: string; runId?: string }> {
  const release = (v: { lastStatus?: string; lastError?: string | null }) =>
    db.update(t.automations).set({ ...v, claimedSlot: null, claimedAt: null, attempts: 0 }).where(eq(t.automations.id, a.id));
  const dedupeKey = slotKey(a);
  try {
    if (a.kind === 'agent') {
      if (!a.agentKey || !isAgentKey(a.agentKey) || !a.prompt) throw new AppError(422, 'La automatización no tiene agente o instrucciones.');
      const [done] = await db.select({ id: t.runs.id }).from(t.runs).where(and(eq(t.runs.userId, a.userId), eq(t.runs.dedupeKey, dedupeKey)));
      const runId = done?.id ?? await createRun(ctx, { agentKey: a.agentKey, trigger: 'automation', input: a.prompt, automationId: a.id, dedupeKey })
        .catch((e: unknown) => { throw isUnique(e) ? new AppError(409, 'La ejecución anterior sigue en marcha o espera tu aprobación.') : e; });
      if (done) await release({});
      else await release({ lastStatus: 'running', lastError: null });
      kick(runId);
      return { runId };
    }
    const reportId = await createReport(ctx, a.reportType as ReportType, { automationId: a.id, dedupeKey });
    await release({ lastStatus: 'done', lastError: null });
    if (ctx.actor.type === 'system') void notify(ctx.userId, 'reports', `/informes/${reportId}`);
    return { reportId };
  } catch (e) {
    if (!(e instanceof AppError)) console.error('[automatizaciones]', a.id, e);
    const message = e instanceof AppError ? e.message : 'Ha fallado por un error interno.';
    // Si la anterior sigue viva, su estado es el que cuenta: la cita se salta y queda anotada.
    const skipped = e instanceof AppError && e.status === 409 && await activeRun(a.id);
    await release(skipped ? {} : { lastStatus: 'failed', lastError: message });
    await logActivity(ctx, { action: skipped ? 'skip' : 'fail', entity: 'automations', entityId: a.id, summary: `${a.name}: ${message}` });
    throw e instanceof AppError ? e : new AppError(500, message);
  }
}

const activeRun = async (automationId: string) =>
  (await db.select({ id: t.runs.id }).from(t.runs).where(and(eq(t.runs.automationId, automationId), inArray(t.runs.status, [...ACTIVE]))).limit(1)).length > 0;

/** Al terminar el agente, su respuesta se guarda como informe. Llamarla dos veces deja un solo informe. */
export async function agentRunFinished(runId: string): Promise<void> {
  const run = await db.query.runs.findFirst({ where: eq(t.runs.id, runId) });
  if (!run?.automationId || (ACTIVE as readonly string[]).includes(run.status)) return;
  const a = await db.query.automations.findFirst({ where: eq(t.automations.id, run.automationId) });
  const ctx = await ctxFor(run.userId, SYSTEM);
  const reportId = await db.transaction(async (tx) => {
    let made: string | undefined;
    if (run.status === 'done') {
      const title = a?.name ?? 'Tarea de agente';
      const [r] = await tx.insert(t.reports).values({ userId: run.userId, type: 'agent', title, summary: run.output, blocks: [], automationId: run.automationId, runId })
        .onConflictDoNothing({ target: t.reports.runId }).returning({ id: t.reports.id });
      if (r) await logActivity(ctx, { action: 'create', entity: 'reports', entityId: r.id, summary: title }, tx);
      made = r?.id;
    }
    if (a) await tx.update(t.automations).set({ lastStatus: run.status === 'done' ? 'done' : 'failed', lastError: run.status === 'done' ? null : (run.error ?? 'Se canceló.') }).where(eq(t.automations.id, a.id));
    return made;
  });
  if (reportId) void notify(run.userId, 'reports', `/informes/${reportId}`);
}

/** Reserva la automatización. Mientras está reservada nadie más puede lanzarla. */
export async function runNow(ctx: Ctx, id: string) {
  const own = and(eq(t.automations.id, id), eq(t.automations.userId, ctx.userId));
  const now = new Date();
  const [a] = await db.update(t.automations).set({ claimedSlot: now, claimedAt: now, lastRunAt: now, attempts: 1 }).where(and(own, isNull(t.automations.claimedSlot))).returning();
  if (a) return execute(ctx, a);
  const [there] = await db.select({ id: t.automations.id }).from(t.automations).where(own);
  throw there ? new AppError(409, 'Esta automatización ya se está ejecutando.') : notFound('Esa automatización');
}

/**
 * Ejecuta lo que toca. La cita se reserva en la misma transacción que bloquea la fila: con varios procesos,
 * cada una se ejecuta una sola vez. Si el servidor estuvo apagado, se recupera una vez.
 */
export async function runDue(): Promise<number> {
  let n = 0;
  for (;;) {
    const claimed = await db.transaction(async (tx) => {
      const [row] = await tx.select({ a: t.automations, tz: t.users.timezone }).from(t.automations).innerJoin(t.users, eq(t.users.id, t.automations.userId))
        // La demostración no trabaja sola: gastaría modelo e informes en datos inventados.
        .where(and(eq(t.automations.enabled, true), isNull(t.automations.claimedSlot), isNull(t.users.demoOf), isNotNull(t.automations.nextRunAt), lte(t.automations.nextRunAt, new Date())))
        .orderBy(t.automations.nextRunAt).limit(1).for('update', { of: t.automations, skipLocked: true });
      if (!row) return null;
      const now = new Date();
      const [a] = await tx.update(t.automations).set({ nextRunAt: nextRun(row.a as Schedule, row.tz), claimedSlot: row.a.nextRunAt, claimedAt: now, lastRunAt: now, attempts: 1 }).where(eq(t.automations.id, row.a.id)).returning();
      return a!;
    });
    if (!claimed) return n;
    n += 1;
    await execute(await ctxFor(claimed.userId, SYSTEM), claimed).catch(() => {});
  }
}

/** Termina lo que un proceso caído dejó a medias: citas reservadas sin resolver y ejecuciones acabadas sin informe. */
export async function recoverAutomations(stale = CLAIM_STALE): Promise<void> {
  const old = new Date(Date.now() - stale);
  for (;;) {
    const a = await db.transaction(async (tx) => {
      const [row] = await tx.select().from(t.automations).where(and(isNotNull(t.automations.claimedSlot), lt(t.automations.claimedAt, old))).limit(1).for('update', { skipLocked: true });
      if (!row) return null;
      const [next] = await tx.update(t.automations).set({ claimedAt: new Date(), attempts: row.attempts + 1 }).where(eq(t.automations.id, row.id)).returning();
      return next!;
    });
    if (!a) break;
    const ctx = await ctxFor(a.userId, SYSTEM);
    if (a.attempts > MAX_ATTEMPTS) {
      const lastError = `Se ha interrumpido ${MAX_ATTEMPTS} veces. Revisa la automatización y ejecútala a mano.`;
      await db.update(t.automations).set({ claimedSlot: null, claimedAt: null, attempts: 0, lastStatus: 'failed', lastError }).where(eq(t.automations.id, a.id));
      await logActivity(ctx, { action: 'fail', entity: 'automations', entityId: a.id, summary: `${a.name}: ${lastError}` });
    } else await execute(ctx, a).catch(() => {});
  }
  const ended = await db.execute<{ id: string }>(sql`select r.id from automations a join lateral (
    select id, status from runs where automation_id = a.id and parent_run_id is null order by created_at desc limit 1) r on true
    where a.last_status = 'running' and a.claimed_slot is null and r.status in ('done','failed','cancelled')`);
  for (const r of [...ended]) await agentRunFinished(r.id);
}
