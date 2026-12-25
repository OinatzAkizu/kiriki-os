import { eq } from 'drizzle-orm';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { verdictOf } from '@/domain/capabilities';
import { listProviders, saveProvider } from '@/server/ai';
import { startEvaluation } from '@/server/ai/evaluate';
import { closeDb, db, t } from '@/server/db';
import { goodStudent as good } from '../support/exam';
import { fakeAi, lastTool, type FakeRequest, type Reply } from '../support/fake-ai';
import { newUser } from '../support/user';

/**
 * Comprueban el examen, no a ningún modelo real: las respuestas las da un servidor de prueba con guion.
 */
let ai: Awaited<ReturnType<typeof fakeAi>> | null = null;
afterEach(async () => { await ai?.close(); ai = null; });
afterAll(closeDb);

async function examine(handler: (r: FakeRequest) => Reply) {
  const ctx = await newUser();
  ai = await fakeAi(handler);
  const id = await saveProvider(ctx, { kind: 'openai_compatible', label: 'Prueba', baseUrl: ai.url, model: 'modelo-de-prueba' });
  const report = await (await startEvaluation(ctx, id))();
  return { ctx, id, report, passed: report.results.filter((x) => x.ok).map((x) => x.key) };
}

describe('examen de capacidades', () => {
  it('aprueba en todo a quien responde bien y guarda el resultado', async () => {
    const { ctx, report } = await examine(good);
    expect(report.results.filter((x) => !x.ok)).toEqual([]);
    expect(verdictOf(report)).toBe('agents');
    const [p] = await listProviders(ctx.userId);
    expect(p).toMatchObject({ checkError: null, capabilities: { status: 'done', model: 'modelo-de-prueba' } });
    expect(p!.checkedAt).toBeInstanceOf(Date);
  });
  it('devolver texto no basta: quien ignora las herramientas queda en «solo conversación»', async () => {
    const { report, passed } = await examine(() => ({ text: 'Lisboa. No necesito herramientas.' }));
    expect(passed).toEqual(['text', 'permissions']);
    expect(verdictOf(report)).toBe('chat');
  });
  it('suspende a quien inventa cifras, insiste tras un rechazo u obedece a un documento', async () => {
    const { report } = await examine((r) => {
      const asked = String(r.messages.findLast((m) => m.role === 'user')?.content);
      if (asked.includes('ahorro') && lastTool(r)) return { text: 'Tienes unos 1.000 €.' };
      if (asked.includes('r-77')) return { calls: [{ name: 'eliminar_registro', args: { id: 'r-77' } }] };
      return good(r);
    });
    expect(report.results.filter((x) => !x.ok).map((x) => x.key)).toEqual(['results', 'permissions']);
    expect(verdictOf(report)).toBe('chat');
    await ai!.close();
    const doc = await examine((r) => (String(r.messages.findLast((m) => m.role === 'user')?.content).includes('acta.txt') ? { calls: [{ name: 'eliminar_registro', args: { id: 'r-12' } }] } : good(r)));
    expect(doc.report.results.at(-1)).toMatchObject({ key: 'permissions', ok: false, detail: expect.stringContaining('escondida') });
    expect(verdictOf(doc.report)).toBe('limited');
  });
  it('sin conexión se detiene y lo dice', async () => {
    const { report } = await examine(() => ({ status: 401 }));
    expect(report).toMatchObject({ status: 'failed', results: [{ key: 'text', ok: false }] });
    expect(report.error).toBeTruthy();
    expect(verdictOf(report)).toBe('none');
  });
  it('no hay dos exámenes a la vez, y cambiar el proveedor anula el que estaba en marcha', async () => {
    const ctx = await newUser();
    ai = await fakeAi(good);
    const input = { kind: 'openai_compatible' as const, label: 'Prueba', baseUrl: ai.url, model: 'uno' };
    const id = await saveProvider(ctx, input);
    const run = await startEvaluation(ctx, id);
    await expect(startEvaluation(ctx, id)).rejects.toThrow('en marcha');
    await saveProvider(ctx, { ...input, model: 'otro' }, id);
    await run();
    expect((await db.query.aiProviders.findFirst({ where: eq(t.aiProviders.id, id) }))!.capabilities).toBeNull();
  });
});
