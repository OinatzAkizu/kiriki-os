import { and, eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, db, t } from '@/server/db';
import { decrypt, encrypt } from '@/server/crypto';
import { listProviders, isPrivateAddress, saveProvider } from '@/server/ai';
import { exportData } from '@/server/services/account';
import { loadAgenda } from '@/server/services/agenda';
import { runDue } from '@/server/services/automations';
import { hasDemo, loadDemo, removeDemo } from '@/server/services/demo';
import { deleteDocument, searchDocuments, uploadDocument } from '@/server/services/documents';
import { loadDashboard } from '@/server/services/dashboard';
import { loadFinance, runForecast } from '@/server/services/finance';
import { loadGoals } from '@/server/services/goals';
import { createRecord, deleteRecord, getRecord, nextRun, searchRecords, updateRecord } from '@/server/services/records';
import { createReport, openReport } from '@/server/services/reports';
import { REPORT_TYPES, type ReportType } from '@/domain/schedule';
import { newUser } from '../support/user';

afterAll(closeDb);

const match = { homeTeam: 'Local', awayTeam: 'Visitante', competition: 'Liga', startsAt: '2026-03-07T10:00', fee: 40, travelAmount: 12 };

describe('libro único', () => {
  it('un partido cobrado se apunta una vez, se corrige y se borra desde su módulo', async () => {
    const ctx = await newUser();
    const account = await createRecord(ctx, 'accounts', { name: 'Banco', openingBalance: 100, openingDate: '2026-01-01' });
    const m = await createRecord(ctx, 'matches', { ...match, status: 'done' });
    const ledger = async () => (await loadFinance(ctx)).txs;

    // Pendiente: está en la previsión y no en los movimientos.
    expect(await ledger()).toHaveLength(0);
    expect((await loadFinance(ctx)).receivables).toMatchObject([{ amount: 52 }]);
    await expect(updateRecord(ctx, 'matches', m.id, { paidAt: '2026-04-01' })).rejects.toThrow('cuenta');

    await updateRecord(ctx, 'matches', m.id, { paidAt: '2026-04-01', accountId: account.id });
    await updateRecord(ctx, 'matches', m.id, { notes: 'otra edición' });
    await updateRecord(ctx, 'matches', m.id, { fee: 45 });
    const txs = await ledger();
    expect(txs.map((x) => x.amount).sort()).toEqual([12, 45]);
    const f = await loadFinance(ctx);
    expect([f.receivables.length, f.liquid]).toEqual([0, 157]);

    await expect(updateRecord(ctx, 'transactions', txs[0]!.id, { amount: 1 })).rejects.toThrow('otro módulo');
    await updateRecord(ctx, 'matches', m.id, { paidAt: null });
    expect(await ledger()).toHaveLength(0);
    await updateRecord(ctx, 'matches', m.id, { paidAt: '2026-04-01' });
    await deleteRecord(ctx, 'matches', m.id);
    expect(await ledger()).toHaveLength(0);
  });

  it('una operación que cambia de signo no deja dos apuntes', async () => {
    const ctx = await newUser();
    const a = await createRecord(ctx, 'accounts', { name: 'Bróker', kind: 'broker' });
    const tr = await createRecord(ctx, 'trades', { symbol: 'eurusd', openedAt: '2026-03-02T10:00', closedAt: '2026-03-02T11:00', pnl: 50, fees: 5, accountId: a.id });
    expect(tr.symbol).toBe('EURUSD');
    await updateRecord(ctx, 'trades', tr.id, { pnl: -20 });
    expect((await loadFinance(ctx)).txs).toMatchObject([{ kind: 'expense', amount: 25 }]);
  });

  it('una cuenta con movimientos no se puede borrar', async () => {
    const ctx = await newUser();
    const a = await createRecord(ctx, 'accounts', { name: 'A' });
    await createRecord(ctx, 'transactions', { amount: 5, category: 'Ocio', accountId: a.id });
    await expect(deleteRecord(ctx, 'accounts', a.id)).rejects.toThrow('Archívala');
  });
});

describe('separación entre usuarios', () => {
  it('nadie lee, cambia, borra ni enlaza lo de otro', async () => {
    const [ana, leo] = [await newUser(), await newUser()];
    const account = await createRecord(ana, 'accounts', { name: 'Privada' });
    const task = await createRecord(ana, 'tasks', { title: 'Secreta' });
    await expect(getRecord(leo, 'tasks', task.id)).rejects.toThrow('ya no existe');
    await expect(updateRecord(leo, 'tasks', task.id, { title: 'x' })).rejects.toThrow('ya no existe');
    await expect(deleteRecord(leo, 'tasks', task.id)).rejects.toThrow('ya no existe');
    await expect(createRecord(leo, 'transactions', { amount: 1, category: 'x', accountId: account.id })).rejects.toMatchObject({ fields: { accountId: expect.any(String) } });
    expect(await searchRecords(leo.userId, 'secreta')).toEqual([]);
    expect(await searchRecords(ana.userId, 'SECRETA')).toHaveLength(1);
  });
});

describe('credenciales', () => {
  it('cifra las claves, no las devuelve y las ata a su dueño', async () => {
    const ctx = await newUser();
    await saveProvider(ctx, { kind: 'openai_compatible', label: 'Local', baseUrl: 'http://127.0.0.1:9/v1', model: 'm', apiKey: 'sk-secreta-1234567890' });
    const seen = JSON.stringify([await listProviders(ctx.userId), await exportData({ id: ctx.userId } as never)]);
    expect(seen).not.toContain('secreta');
    expect(seen).not.toContain('encryptedKey');
    const c = encrypt('hola', 'ai:1');
    expect(decrypt(c, 'ai:1')).toBe('hola');
    expect(() => decrypt(c, 'ai:2')).toThrow();
    const [p] = await listProviders(ctx.userId);
    await expect(saveProvider(ctx, { kind: 'openai_compatible', label: 'Local', baseUrl: 'http://malo.example/v1', model: 'm' }, p!.id)).rejects.toMatchObject({ fields: { apiKey: expect.any(String) } });
  });
  it('reconoce las direcciones privadas', () => {
    expect(['127.0.0.1', '10.1.1.1', '169.254.169.254', '::1', '::ffff:192.168.1.1', 'fd00::1'].every(isPrivateAddress)).toBe(true);
    expect(['1.1.1.1', '172.32.0.1', '2606:4700::1111'].some(isPrivateAddress)).toBe(false);
  });
});

describe('registros', () => {
  it('interpreta las horas en la zona del usuario y las lleva a la agenda', async () => {
    const ctx = await newUser();
    const e = await createRecord(ctx, 'events', { title: 'Cita', startsAt: '2026-07-10T00:30' });
    expect((e.startsAt as Date).toISOString()).toBe('2026-07-09T22:30:00.000Z');
    expect(await loadAgenda(ctx, '2026-07-10', '2026-07-10')).toMatchObject([{ title: 'Cita', time: '00:30' }]);
  });
  it('los objetivos conectados leen de su módulo', async () => {
    const ctx = await newUser();
    await createRecord(ctx, 'goals', { title: 'Partidos', area: 'refereeing', metric: 'matches_done', target: 2, startDate: '2026-01-01' });
    await createRecord(ctx, 'matches', { ...match, status: 'done' });
    expect((await loadGoals(ctx))[0]!.progress).toMatchObject({ current: 1, ratio: 0.5 });
  });
  it('un dato estructurado no se duplica', async () => {
    const ctx = await newUser();
    const fact = { content: 'Valencia', kind: 'fact', factKey: 'ciudad' };
    await createRecord(ctx, 'memories', fact);
    await expect(createRecord(ctx, 'memories', fact)).rejects.toMatchObject({ status: 409 });
  });
});

describe('automatizaciones e informes', () => {
  it('calcula la siguiente cita en hora local, también tras el cambio de hora', () => {
    const s = { frequency: 'weekly', weekday: 7, monthDay: null, time: '21:00' };
    expect(nextRun(s, 'Europe/Madrid', new Date('2026-03-28T12:00Z'))!.toISOString()).toBe('2026-03-29T19:00:00.000Z');
  });
  it('dos procesos a la vez ejecutan una sola vez lo pendiente', async () => {
    const ctx = await newUser();
    const a = await createRecord(ctx, 'automations', { name: 'Diario', kind: 'report', reportType: 'daily', frequency: 'daily', time: '08:00' });
    await db.update(t.automations).set({ nextRunAt: new Date(Date.now() - 1000) }).where(eq(t.automations.id, a.id));
    await Promise.all([runDue(), runDue(), runDue()]);
    const mine = await db.select().from(t.reports).where(eq(t.reports.userId, ctx.userId));
    expect(mine).toHaveLength(1);
    const row = await getRecord(ctx, 'automations', a.id);
    expect(row.lastStatus).toBe('done');
    expect((row.nextRunAt as Date).getTime()).toBeGreaterThan(Date.now());
  });
});

describe('documentos', () => {
  it('extrae, busca y borra el contenido', async () => {
    const ctx = await newUser();
    const d = await uploadDocument(ctx, new File(['Artículo 4. La duración del descanso será de quince minutos.'], '../regla mento.txt'));
    expect(d).toMatchObject({ status: 'ready', name: '.._regla mento.txt' });
    expect((await searchDocuments(ctx.userId, '¿duracion del descanso?'))[0]).toMatchObject({ documentId: d.id });
    expect(await searchDocuments((await newUser()).userId, 'descanso')).toEqual([]);
    await deleteDocument(ctx, d.id);
    expect(await db.select().from(t.documentChunks).where(eq(t.documentChunks.documentId, d.id))).toEqual([]);
    await expect(uploadDocument(ctx, new File(['x'], 'virus.exe'))).rejects.toMatchObject({ status: 415 });
    await expect(uploadDocument(ctx, new File(['no soy pdf'], 'a.pdf'))).rejects.toMatchObject({ status: 422 });
  });
});

describe('demostración y borrado', () => {
  it('se carga marcada, alimenta todos los informes y se quita sin tocar lo real', async () => {
    const ctx = await newUser();
    await loadDemo(ctx);
    const f = await loadFinance(ctx);
    expect(f.txs.length).toBeGreaterThan(100);
    expect(f.txs.every((x) => x.isDemo)).toBe(true);
    expect(runForecast(f).months).toHaveLength(6);
    expect((await loadDashboard(ctx)).worth.length).toBeGreaterThan(20);
    for (const type of Object.keys(REPORT_TYPES) as ReportType[]) {
      const r = await openReport(ctx.userId, await createReport(ctx, type));
      expect(r.blocks.length, type).toBeGreaterThan(0);
    }
    const real = await createRecord(ctx, 'transactions', { amount: 9, category: 'Ocio', accountId: f.accounts[0]!.id });
    expect(await removeDemo(ctx)).toEqual({ kept: 1 });
    expect((await loadFinance(ctx)).txs.map((x) => x.id)).toEqual([real.id]);
    expect(await hasDemo(ctx.userId)).toBe(false);
  }, 60_000);

  it('borrar la cuenta elimina todo lo del usuario', async () => {
    const ctx = await newUser();
    const a = await createRecord(ctx, 'accounts', { name: 'A' });
    await createRecord(ctx, 'transactions', { amount: 5, category: 'Ocio', accountId: a.id });
    await db.delete(t.users).where(eq(t.users.id, ctx.userId));
    expect(await db.select().from(t.transactions).where(and(eq(t.transactions.userId, ctx.userId)))).toEqual([]);
  });
});
