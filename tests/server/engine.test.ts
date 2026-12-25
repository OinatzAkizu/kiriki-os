import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { saveAgent } from '@/server/agents/registry';
import { advance, cancelRun, createRun, decideApproval, recoverRuns, resumeRun } from '@/server/agents/runtime';
import type { RunState } from '@/server/agents/state';
import { saveProvider } from '@/server/ai';
import { closeDb, db, t } from '@/server/db';
import type { Ctx } from '@/server/services/activity';
import { recoverAutomations, runNow } from '@/server/services/automations';
import { sendMessage } from '@/server/services/conversations';
import { createRecord, getRecord } from '@/server/services/records';
import { pendingApprovals } from '@/server/services/runs';
import { fakeAi, lastTool, type FakeRequest, type Reply } from '../support/fake-ai';
import { newUser, runIn, until } from '../support/user';

let ai: Awaited<ReturnType<typeof fakeAi>> | null = null;
afterEach(async () => { await ai?.close(); ai = null; });
afterAll(closeDb);

async function setup(handler: (r: FakeRequest) => Reply | Promise<Reply>): Promise<Ctx> {
  const ctx = await newUser();
  ai = await fakeAi(handler);
  await saveProvider(ctx, { kind: 'openai_compatible', label: 'Prueba', baseUrl: ai.url, model: 'modelo-de-prueba' });
  return ctx;
}
const run = async (id: string) => (await db.query.runs.findFirst({ where: eq(t.runs.id, id) }))!;
const tasks = (ctx: Ctx) => db.select().from(t.tasks).where(eq(t.tasks.userId, ctx.userId));
const steps = (id: string) => db.select().from(t.runSteps).where(eq(t.runSteps.runId, id)).orderBy(t.runSteps.createdAt);
const approval = (ctx: Ctx) => until(async () => (await pendingApprovals(ctx.userId))[0]);
const addTask = { calls: [{ name: 'create_task', args: { title: 'Única' } }] };
const oneTask = (r: FakeRequest): Reply => (lastTool(r) ? { text: 'Hecho.' } : addTask);

/** Deja la ejecución como si el proceso hubiera caído justo después de pedir la herramienta y antes de anotar que terminó. */
async function crashAfterCall(id: string): Promise<void> {
  const { state } = await run(id);
  const asked = state!.messages.findIndex((m) => m.role === 'assistant');
  const calls = state!.messages[asked]!.role === 'assistant' ? (state!.messages[asked] as { toolCalls: RunState['pending'][number]['call'][] }).toolCalls : [];
  const cut: RunState = { ...state!, messages: state!.messages.slice(0, asked + 1), turns: 1, pending: calls.map((call, i) => ({ call, key: `1:${i}`, at: Date.now() })) };
  await db.update(t.runs).set({ status: 'running', state: cut, leaseId: randomUUID(), heartbeatAt: new Date(0), output: '', finishedAt: null }).where(eq(t.runs.id, id));
}

describe('interrupciones y reintentos', () => {
  it('si cae después de crear un registro, retomar no lo duplica', async () => {
    const ctx = await setup(oneTask);
    const { runId } = await sendMessage(ctx, { text: 'crea la tarea', agentKey: 'productivity' });
    await runIn(runId, 'done');
    await crashAfterCall(runId);
    await recoverRuns();
    expect(await runIn(runId, 'done')).toMatchObject({ output: 'Hecho.', recoveries: 1 });
    expect(await tasks(ctx)).toHaveLength(1);
    expect(await steps(runId)).toHaveLength(1);
  });

  it('si cae antes de guardar el cambio, retomar lo hace una vez', async () => {
    const ctx = await setup(oneTask);
    const { runId } = await sendMessage(ctx, { text: 'crea la tarea', agentKey: 'productivity' });
    await runIn(runId, 'done');
    await crashAfterCall(runId);
    // El registro y su recibo van en la misma transacción: si falta uno, faltan los dos.
    await db.delete(t.tasks).where(eq(t.tasks.userId, ctx.userId));
    await db.update(t.runSteps).set({ result: null, status: 'running' }).where(eq(t.runSteps.runId, runId));
    await recoverRuns();
    await runIn(runId, 'done');
    expect(await tasks(ctx)).toHaveLength(1);
  });

  it('un registro y su recibo se guardan juntos o no se guarda ninguno', async () => {
    const ctx = await setup(oneTask);
    const { runId } = await sendMessage(ctx, { text: 'crea la tarea', agentKey: 'productivity' });
    await runIn(runId, 'done');
    const [task] = await tasks(ctx);
    const [step] = await steps(runId);
    expect(step!.result!.content).toContain(task!.id);
  });

  it('si el modelo falla tras crear un registro, reintentar sigue desde ese paso', async () => {
    let broken = true;
    const ctx = await setup((r) => (lastTool(r) ? (broken ? { status: 400 } : { text: 'Terminado.' }) : addTask));
    const { runId } = await sendMessage(ctx, { text: 'crea la tarea', agentKey: 'productivity' });
    await runIn(runId, 'failed');
    broken = false;
    await resumeRun(ctx, runId);
    expect((await runIn(runId, 'done')).output).toBe('Terminado.');
    expect(await tasks(ctx)).toHaveLength(1);
    await expect(resumeRun(ctx, runId)).rejects.toThrow('fallida o cancelada');
  });

  it('reintenta solo los fallos pasajeros del proveedor', async () => {
    let calls = 0;
    const ctx = await setup(() => { calls += 1; return calls === 1 ? { status: 503 } : { text: 'ya' }; });
    const { runId } = await sendMessage(ctx, { text: 'hola', agentKey: 'kiriki' });
    expect((await runIn(runId, 'done')).output).toBe('ya');
    expect(calls).toBe(2);
  });

  it('deja de retomar lo que cae una y otra vez', async () => {
    const ctx = await setup(() => ({ text: 'x' }));
    const { runId } = await sendMessage(ctx, { text: 'hola', agentKey: 'kiriki' });
    await runIn(runId, 'done');
    await db.update(t.runs).set({ status: 'running', leaseId: randomUUID(), heartbeatAt: new Date(0), recoveries: 3 }).where(eq(t.runs.id, runId));
    await recoverRuns();
    expect((await run(runId))).toMatchObject({ status: 'failed', error: expect.stringContaining('interrumpido 4 veces') });
  });
});

describe('concurrencia', () => {
  it('muchos procesos a la vez avanzan la ejecución una sola vez', async () => {
    const ctx = await setup(oneTask);
    const id = await createRun(ctx, { agentKey: 'productivity', trigger: 'chat', input: 'crea la tarea' });
    await Promise.all(Array.from({ length: 6 }, () => advance(id)));
    await runIn(id, 'done');
    expect(ai!.requests).toHaveLength(2);
    expect(await tasks(ctx)).toHaveLength(1);
  });

  it('quien pierde el turno ya no puede escribir nada', async () => {
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const ctx = await setup(async (r) => { if (!lastTool(r)) await gate; return oneTask(r); });
    const id = await createRun(ctx, { agentKey: 'productivity', trigger: 'chat', input: 'crea la tarea' });
    const old = advance(id);
    await until(async () => ai!.requests.length > 0);
    await db.update(t.runs).set({ leaseId: randomUUID() }).where(eq(t.runs.id, id));
    release();
    await old;
    expect(await tasks(ctx)).toHaveLength(0);
    expect(await steps(id)).toHaveLength(0);
    expect((await run(id)).status).toBe('running');
  });
});

describe('encargos, aprobaciones y cancelación', () => {
  const team = (r: FakeRequest): Reply => {
    if (r.messages[0]!.content!.startsWith('Eres KIRIKI')) return lastTool(r) ? { text: `Informe: ${lastTool(r)}` } : { calls: [{ name: 'delegate', args: { agent: 'refereeing', task: 'Anota el partido' } }] };
    return lastTool(r) ? { text: 'anotado' } : { calls: [{ name: 'create_match', args: { homeTeam: 'A', awayTeam: 'B', competition: 'Liga', startsAt: '2026-05-01T10:00' } }] };
  };
  const matches = (ctx: Ctx) => db.select().from(t.matches).where(eq(t.matches.userId, ctx.userId));
  const children = (id: string) => db.select().from(t.runs).where(eq(t.runs.parentRunId, id));

  it('cancelar detiene el encargo y anula su permiso; reintentar vuelve a preguntar sin crear otro encargo', async () => {
    const ctx = await setup(team);
    await saveAgent(ctx, 'refereeing', { permissions: { create_match: 'ask' } });
    const { runId } = await sendMessage(ctx, { text: 'anota', agentKey: 'kiriki' });
    const first = await approval(ctx);
    await runIn(runId, 'waiting');
    await cancelRun(ctx, runId);
    expect((await children(runId)).map((c) => c.status)).toEqual(['cancelled']);
    expect(await pendingApprovals(ctx.userId)).toEqual([]);
    await expect(decideApproval(ctx, first.id, true)).rejects.toThrow('ya estaba resuelta');
    expect(await matches(ctx)).toHaveLength(0);

    await resumeRun(ctx, runId);
    const second = await approval(ctx);
    expect(second.id).not.toBe(first.id);
    await decideApproval(ctx, second.id, true);
    expect((await runIn(runId, 'done')).output).toBe('Informe: anotado');
    expect(await children(runId)).toHaveLength(1);
    expect(await matches(ctx)).toHaveLength(1);
  });

  it('un encargo terminado que el padre no llegó a recoger se recoge al recuperarse', async () => {
    const ctx = await setup(team);
    await saveAgent(ctx, 'refereeing', { permissions: { create_match: 'allow' } });
    const { runId } = await sendMessage(ctx, { text: 'anota', agentKey: 'kiriki' });
    await runIn(runId, 'done');
    await crashAfterCall(runId);
    await db.update(t.runSteps).set({ result: null, status: 'waiting' }).where(eq(t.runSteps.runId, runId));
    await recoverRuns();
    expect((await runIn(runId, 'done')).output).toBe('Informe: anotado');
    expect(await children(runId)).toHaveLength(1);
    expect(await matches(ctx)).toHaveLength(1);
  });

  it('cancela los encargos que se quedaron sin padre', async () => {
    const ctx = await setup(team);
    await saveAgent(ctx, 'refereeing', { permissions: { create_match: 'ask' } });
    const { runId } = await sendMessage(ctx, { text: 'anota', agentKey: 'kiriki' });
    await approval(ctx);
    await runIn(runId, 'waiting');
    await db.update(t.runs).set({ status: 'failed' }).where(eq(t.runs.id, runId));
    await recoverRuns();
    expect((await children(runId)).map((c) => c.status)).toEqual(['cancelled']);
    expect(await pendingApprovals(ctx.userId)).toEqual([]);
  });

  it('una decisión tomada con el servidor caído se aplica al volver', async () => {
    const ctx = await setup((r) => (lastTool(r) ? { text: 'fin' } : addTask));
    await saveAgent(ctx, 'productivity', { permissions: { create_task: 'ask' } });
    const { runId } = await sendMessage(ctx, { text: 'x', agentKey: 'productivity' });
    const a = await approval(ctx);
    await runIn(runId, 'waiting');
    await db.update(t.approvals).set({ status: 'approved' }).where(eq(t.approvals.id, a.id));
    await db.update(t.runs).set({ heartbeatAt: new Date(0) }).where(eq(t.runs.id, runId));
    await recoverRuns();
    await runIn(runId, 'done');
    expect(await tasks(ctx)).toHaveLength(1);
  });

  it('una ejecución de la V0.1 que pudo escribir no se repite a ciegas', async () => {
    const ctx = await setup(oneTask);
    const { runId } = await sendMessage(ctx, { text: 'x', agentKey: 'productivity' });
    const done = await runIn(runId, 'done');
    const { version: _v, ...old } = done.state!;
    await db.update(t.runs).set({ status: 'failed', state: old }).where(eq(t.runs.id, runId));
    await expect(resumeRun(ctx, runId)).rejects.toThrow('V0.1');
    expect(await tasks(ctx)).toHaveLength(1);
  });
});

describe('automatizaciones de agente', () => {
  const make = (ctx: Ctx) => createRecord(ctx, 'automations', { name: 'Domingo', kind: 'agent', agentKey: 'kiriki', prompt: 'Haz el plan', frequency: 'weekly', weekday: 7, time: '21:00' });
  it('no lanza otra mientras la anterior sigue en marcha', async () => {
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const ctx = await setup(async () => { await gate; return { text: 'plan' }; });
    const a = await make(ctx);
    const { runId } = await runNow(ctx, a.id);
    await expect(runNow(ctx, a.id)).rejects.toThrow('sigue en marcha');
    expect((await getRecord(ctx, 'automations', a.id)).lastStatus).toBe('running');
    release();
    await runIn(runId!, 'done');
  });
  it('si cae entre la respuesta y el informe, lo escribe después una sola vez', async () => {
    const ctx = await setup(() => ({ text: 'Plan' }));
    const a = await make(ctx);
    const reports = () => db.select().from(t.reports).where(and(eq(t.reports.userId, ctx.userId), eq(t.reports.automationId, a.id)));
    await runNow(ctx, a.id);
    await until(async () => (await getRecord(ctx, 'automations', a.id)).lastStatus === 'done');
    await db.delete(t.reports).where(eq(t.reports.userId, ctx.userId));
    await db.update(t.automations).set({ lastStatus: 'running' }).where(eq(t.automations.id, a.id));
    await Promise.all([recoverAutomations(), recoverAutomations()]);
    expect(await reports()).toMatchObject([{ summary: 'Plan' }]);
    expect((await getRecord(ctx, 'automations', a.id)).lastStatus).toBe('done');
  });
});
