import { and, eq, sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, db, t } from '@/server/db';
import { decrypt, encrypt } from '@/server/crypto';
import { getProvider, isPrivateAddress, listProviders, saveProvider } from '@/server/ai';
import { exportData } from '@/server/services/account';
import { loadAgenda } from '@/server/services/agenda';
import { recoverAutomations, runDue } from '@/server/services/automations';
import { findDemo, openDemo, removeDemo } from '@/server/services/demo';
import { deleteDocument, searchDocuments, uploadDocument } from '@/server/services/documents';
import { loadDashboard } from '@/server/services/dashboard';
import { loadFinance, runForecast } from '@/server/services/finance';
import { loadGoals } from '@/server/services/goals';
import { loadTrading } from '@/server/services/trading';
import { createRecord, deleteRecord, getRecord, nextRun, searchRecords, updateRecord } from '@/server/services/records';
import { createReport, openReport } from '@/server/services/reports';
import { REPORT_TYPES, type ReportType } from '@/domain/schedule';
import { addDays, dayIn } from '@/domain/time';
import { reviewPlan } from '@/domain/trading';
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

describe('finanzas con fechas y estados', () => {
  const day = (n: number) => addDays(dayIn(new Date(), 'Europe/Madrid'), n);
  it('un movimiento futuro queda previsto, no toca el saldo y se confirma al hacerse', async () => {
    const ctx = await newUser();
    const a = await createRecord(ctx, 'accounts', { name: 'Banco', openingBalance: 100, openingDate: day(-30) });
    const x = await createRecord(ctx, 'transactions', { amount: 40, category: 'Viajes', accountId: a.id, date: day(5), status: 'posted' });
    expect(x.status).toBe('planned');
    let f = await loadFinance(ctx);
    expect([f.liquid, f.planned.length]).toEqual([100, 1]);
    expect(runForecast(f, 2).months.at(-1)!.balance).toBe(60);
    await updateRecord(ctx, 'transactions', x.id, { status: 'posted', date: day(0) });
    f = await loadFinance(ctx);
    expect([f.liquid, f.planned.length]).toEqual([60, 0]);
  });
  it('lo anterior al saldo inicial queda en el historial sin sumar dos veces', async () => {
    const ctx = await newUser();
    const a = await createRecord(ctx, 'accounts', { name: 'Banco', openingBalance: 100, openingDate: day(-10) });
    const x = await createRecord(ctx, 'transactions', { amount: 40, category: 'Viajes', accountId: a.id, date: day(-20) });
    const f = await loadFinance(ctx);
    expect([f.liquid, f.beforeOpening.has(x.id), f.txs.length]).toEqual([100, true, 1]);
  });
  it('enlaza el pago con su fijo por el concepto, y respeta que se quite el enlace', async () => {
    const ctx = await newUser();
    const a = await createRecord(ctx, 'accounts', { name: 'Banco', openingBalance: 100, openingDate: day(-60) });
    const r = await createRecord(ctx, 'recurring', { name: 'Alquiler', kind: 'expense', amount: 30, category: 'Vivienda', dayOfMonth: 1 });
    const x = await createRecord(ctx, 'transactions', { amount: 30, category: 'Vivienda', description: 'alquiler', accountId: a.id });
    expect(x.recurringId).toBe(r.id);
    expect((await updateRecord(ctx, 'transactions', x.id, { recurringId: null })).recurringId).toBeNull();
    expect((await updateRecord(ctx, 'transactions', x.id, { amount: 31 })).recurringId).toBeNull();
    const odd = await createRecord(ctx, 'transactions', { amount: 30, category: 'Vivienda', description: 'Alquiler', extraordinary: true, accountId: a.id });
    expect(odd.recurringId).toBeNull();
    await expect(createRecord(ctx, 'transactions', { kind: 'income', amount: 30, category: 'x', recurringId: r.id, accountId: a.id })).rejects.toMatchObject({ fields: { recurringId: expect.any(String) } });
  });
  it('un partido se espera en su fecha de cobro', async () => {
    const ctx = await newUser();
    const m = await createRecord(ctx, 'matches', { ...match, startsAt: `${day(-3)}T10:00`, status: 'done' });
    expect((await loadFinance(ctx)).receivables).toMatchObject([{ date: day(27), state: 'due' }]);
    await updateRecord(ctx, 'matches', m.id, { paymentDueOn: day(-1) });
    expect((await loadFinance(ctx)).receivables).toMatchObject([{ date: day(-1), state: 'overdue' }]);
  });
});

describe('capital y riesgo de trading', () => {
  it('cada operación guarda el capital y el límite del día en que se abrió', async () => {
    const ctx = await newUser();
    const op = (openedAt: string, more = {}) => createRecord(ctx, 'trades', { symbol: 'NAS100', openedAt, riskAmount: 60, ...more });
    const early = await op('2026-01-05T10:00');
    expect([early.capitalAtOpen, early.riskLimitAtOpen]).toEqual([null, null]);
    await createRecord(ctx, 'capital', { kind: 'opening', amount: 2000, at: '2026-02-01T00:00' });
    await createRecord(ctx, 'capital', { kind: 'bonus', amount: 500, at: '2026-02-01T00:00' });
    await createRecord(ctx, 'riskRules', { maxRiskPercent: 2, since: '2026-02-01T00:00' });
    const a = await op('2026-02-10T10:00', { closedAt: '2026-02-10T11:00', pnl: 1000 });
    expect([a.capitalAtOpen, a.riskLimitAtOpen]).toEqual([2000, 40]);
    const b = await op('2026-02-11T10:00');
    expect([b.capitalAtOpen, b.riskLimitAtOpen]).toEqual([3000, 60]);
    // Lo que venga después no cambia lo ya abierto.
    await createRecord(ctx, 'capital', { kind: 'deposit', amount: 50_000, at: '2026-03-01T00:00' });
    await createRecord(ctx, 'riskRules', { maxRiskPercent: 0.1, since: '2026-03-01T00:00' });
    await updateRecord(ctx, 'trades', a.id, { notes: 'revisada' });
    const d = await loadTrading(ctx);
    expect(d.trades.map((x) => [x.capitalAtOpen, x.riskLimitAtOpen])).toEqual([[3000, 60], [2000, 40], [null, null]]);
    expect(reviewPlan(d.trades)).toMatchObject({ oversized: [{ id: a.id, risk: 60, limit: 40 }], checked: 2, unknown: 1 });
    expect(d.capital).toMatchObject({ own: 52_000, bonus: 500, results: 1000, equity: 53_000 });
  });
  it('completar el historial rellena lo que faltaba sin tocar lo grabado a mano', async () => {
    const ctx = await newUser();
    const x = await createRecord(ctx, 'trades', { symbol: 'NAS100', openedAt: '2026-02-10T10:00', riskAmount: 60, riskLimitAtOpen: 77 });
    await createRecord(ctx, 'capital', { kind: 'opening', amount: 1000, at: '2026-01-01T00:00' });
    await createRecord(ctx, 'riskRules', { maxRiskPercent: 1, since: '2026-01-01T00:00' });
    expect(await getRecord(ctx, 'trades', x.id)).toMatchObject({ capitalAtOpen: 1000, riskLimitAtOpen: 77 });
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

describe('automatizaciones interrumpidas', () => {
  it('retoma la cita que quedó a medias y no repite el informe si ya existía', async () => {
    const ctx = await newUser();
    const a = await createRecord(ctx, 'automations', { name: 'Diario', kind: 'report', reportType: 'daily', frequency: 'daily', time: '08:00' });
    const reports = () => db.select().from(t.reports).where(eq(t.reports.userId, ctx.userId));
    const slot = new Date('2026-03-02T07:00:00Z');
    // El proceso cayó tras reservar la cita. En la segunda vuelta, además, el informe ya estaba guardado.
    for (let i = 0; i < 2; i += 1) {
      await db.update(t.automations).set({ claimedSlot: slot, claimedAt: new Date(0), attempts: 1 }).where(eq(t.automations.id, a.id));
      await recoverAutomations();
      expect(await reports()).toHaveLength(1);
      expect(await getRecord(ctx, 'automations', a.id)).toMatchObject({ claimedSlot: null, lastStatus: 'done', attempts: 0 });
    }
    await db.update(t.automations).set({ claimedSlot: new Date(), claimedAt: new Date(0), attempts: 3 }).where(eq(t.automations.id, a.id));
    await recoverAutomations();
    expect(await reports()).toHaveLength(1);
    expect((await getRecord(ctx, 'automations', a.id)).lastError).toContain('interrumpido 3 veces');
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
  /** Todo lo que pertenece a un usuario, tabla por tabla. */
  const contents = async (userId: string) => {
    const tables = await db.execute<{ t: string }>(sql`select c.table_name as t from information_schema.columns c where c.table_schema = 'public' and c.column_name = 'user_id' order by 1`);
    return Object.fromEntries(await Promise.all([...tables].map(async ({ t: name }) => [name, JSON.stringify([...await db.execute(sql`select * from ${sql.identifier(name)} where user_id = ${userId} order by 1`)])])));
  };

  it('vive en otro entorno, alimenta todos los informes y borrarla no cambia nada real', async () => {
    const ctx = await newUser();
    const bank = await createRecord(ctx, 'accounts', { name: 'Mi banco', openingBalance: 100 });
    await createRecord(ctx, 'projects', { name: 'Mi proyecto' });
    await createRecord(ctx, 'transactions', { amount: 9, category: 'Ocio', accountId: bank.id });
    const before = await contents(ctx.userId);

    const envId = await openDemo({ ...ctx, name: 'Prueba' });
    const env = { ...ctx, userId: envId };
    expect(await openDemo({ ...ctx, name: 'Prueba' })).toBe(envId);
    const f = await loadFinance(env);
    expect(f.txs.length).toBeGreaterThan(100);
    expect(runForecast(f).months).toHaveLength(6);
    expect((await loadDashboard(env)).worth.length).toBeGreaterThan(20);
    for (const type of Object.keys(REPORT_TYPES) as ReportType[]) {
      const r = await openReport(envId, await createReport(env, type));
      expect(r.blocks.length, type).toBeGreaterThan(0);
    }
    // Ninguna referencia cruza la frontera, en ninguna dirección.
    expect((await loadFinance(ctx)).liquid).toBe(91);
    await expect(createRecord(ctx, 'transactions', { amount: 1, category: 'x', accountId: f.accounts[0]!.id })).rejects.toMatchObject({ fields: { accountId: expect.any(String) } });
    await expect(createRecord(env, 'transactions', { amount: 1, category: 'x', accountId: bank.id })).rejects.toMatchObject({ fields: { accountId: expect.any(String) } });
    await expect(createRecord(ctx, 'tasks', { title: 'x', projectId: (await db.query.projects.findFirst({ where: eq(t.projects.userId, envId) }))!.id })).rejects.toThrow();
    expect(await contents(ctx.userId)).toEqual(before);

    await removeDemo(ctx.userId);
    expect(await findDemo(ctx.userId)).toBeUndefined();
    expect(Object.values(await contents(envId)).every((v) => v === '[]')).toBe(true);
    expect(await contents(ctx.userId)).toEqual(before);
  }, 60_000);

  it('la demostración no ejecuta automatizaciones por su cuenta y usa los modelos del titular sin poder cambiarlos', async () => {
    const ctx = await newUser();
    await saveProvider(ctx, { kind: 'openai_compatible', label: 'Mío', baseUrl: 'http://127.0.0.1:9/v1', model: 'm' });
    const env = { ...ctx, userId: await openDemo({ ...ctx, name: 'Prueba' }) };
    const [p] = await listProviders(env.userId);
    expect(p).toMatchObject({ label: 'Mío' });
    await expect(getProvider(env.userId, p!.id)).rejects.toThrow('ya no existe');
    const a = await createRecord(env, 'automations', { name: 'Diario', kind: 'report', reportType: 'daily', frequency: 'daily', time: '08:00' });
    await db.update(t.automations).set({ nextRunAt: new Date(Date.now() - 1000) }).where(eq(t.automations.id, a.id));
    await runDue();
    expect(await db.select().from(t.reports).where(eq(t.reports.userId, env.userId))).toEqual([]);
  }, 60_000);

  it('borrar la cuenta elimina todo lo del usuario', async () => {
    const ctx = await newUser();
    const a = await createRecord(ctx, 'accounts', { name: 'A' });
    await createRecord(ctx, 'transactions', { amount: 5, category: 'Ocio', accountId: a.id });
    await db.delete(t.users).where(eq(t.users.id, ctx.userId));
    expect(await db.select().from(t.transactions).where(and(eq(t.transactions.userId, ctx.userId)))).toEqual([]);
  });
});
