import 'server-only';
import { and, eq, isNotNull } from 'drizzle-orm';
import { addDays, addMonths, dayIn, monthEnd, monthOf, weekStart } from '@/domain/time';
import { db, t } from '../db';
import { AppError } from '../errors';
import { logActivity, SYSTEM, type Ctx } from './activity';
import { createRecord } from './records';

/**
 * La demostración es otro propietario de datos, ligado a la cuenta por `users.demo_of`.
 * No hay nada que separar después: una consulta con los datos reales no puede ver la demostración, ni al revés.
 */
export const findDemo = (ownerId: string) => db.query.users.findFirst({ where: eq(t.users.demoOf, ownerId), columns: { id: true, preferences: true, createdAt: true } });

const PREPARING = 2 * 60_000;

/** Crea el entorno la primera vez y devuelve su identificador. */
export async function openDemo(owner: Ctx & { name: string; theme?: 'dark' | 'light' | 'system' }): Promise<string> {
  const old = await findDemo(owner.userId);
  if (old?.preferences.demoReady) return old.id;
  if (old && Date.now() - old.createdAt.getTime() < PREPARING) throw new AppError(409, 'La demostración se está preparando. Espera unos segundos y vuelve a entrar.');
  // Una carga que se quedó a medias no sirve: se empieza de nuevo.
  if (old) await db.delete(t.users).where(and(eq(t.users.id, old.id), isNotNull(t.users.demoOf)));
  const [env] = await db.insert(t.users).values({
    // Ni el correo ni la contraseña son válidos para entrar.
    email: `demo:${owner.userId}`, passwordHash: '!', name: owner.name, timezone: owner.tz, currency: owner.currency, demoOf: owner.userId, preferences: { theme: owner.theme },
  }).onConflictDoNothing().returning({ id: t.users.id });
  if (!env) throw new AppError(409, 'La demostración se está preparando. Espera unos segundos y vuelve a entrar.');
  const ctx: Ctx = { userId: env.id, tz: owner.tz, currency: owner.currency, actor: SYSTEM };
  try {
    await fill(ctx);
    await db.delete(t.activity).where(eq(t.activity.userId, env.id));
    await logActivity(ctx, { action: 'create', entity: 'demo', summary: 'Datos de demostración cargados' });
    await db.update(t.users).set({ preferences: { theme: owner.theme, demoReady: true } }).where(eq(t.users.id, env.id));
  } catch (e) {
    await db.delete(t.users).where(eq(t.users.id, env.id));
    throw e;
  }
  return env.id;
}

/** Borra el entorno entero. Los datos reales pertenecen a otro usuario: no hay forma de que esto los toque. */
export async function removeDemo(ownerId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(t.sessions).set({ demo: false }).where(eq(t.sessions.userId, ownerId));
    await tx.delete(t.users).where(eq(t.users.demoOf, ownerId));
  });
}

/** Secuencia fija: los datos de demostración son siempre los mismos. */
function sequence(seed: number) {
  let s = seed;
  return () => { s = (s * 1_103_515_245 + 12_345) % 2_147_483_648; return s / 2_147_483_648; };
}

/** Datos inventados. Pasan por las mismas reglas que los reales. */
async function fill(ctx: Ctx): Promise<void> {
  const add = (key: Parameters<typeof createRecord>[1], raw: Record<string, unknown>) => createRecord(ctx, key, raw);
  const rnd = sequence(42);
  const between = (a: number, b: number) => Math.round((a + rnd() * (b - a)) * 100) / 100;
  const today = dayIn(new Date(), ctx.tz);
  const month = monthOf(today);
  const start = `${addMonths(month, -7)}-01`;

  const bank = await add('accounts', { name: 'Cuenta nómina (demo)', kind: 'bank', openingBalance: 2840, openingDate: start });
  const savings = await add('accounts', { name: 'Ahorro (demo)', kind: 'savings', openingBalance: 5200, openingDate: start });
  const broker = await add('accounts', { name: 'Bróker (demo)', kind: 'broker', openingBalance: 3000, openingDate: start });

  await Promise.all([
    add('recurring', { name: 'Nómina', kind: 'income', amount: 1780, category: 'Nómina', dayOfMonth: 28, startDate: start }),
    add('recurring', { name: 'Alquiler', kind: 'expense', amount: 640, category: 'Vivienda', dayOfMonth: 1, startDate: start }),
    add('recurring', { name: 'Seguro del coche', kind: 'expense', amount: 38.5, category: 'Seguros', dayOfMonth: 5, startDate: start }),
  ]);

  const movements: Record<string, unknown>[] = [];
  const spend = (date: string, amount: number, category: string, description: string) => { if (date <= today) movements.push({ kind: 'expense', date, amount, category, description, accountId: bank.id }); };
  for (let i = 7; i >= 0; i -= 1) {
    const m = addMonths(month, -i);
    const on = (d: number) => { const x = `${m}-${String(d).padStart(2, '0')}`; return x > monthEnd(m) ? monthEnd(m) : x; };
    spend(on(1), 640, 'Vivienda', 'Alquiler');
    spend(on(5), 38.5, 'Seguros', 'Seguro del coche');
    spend(on(3), 12.99, 'Suscripciones', 'Música en streaming');
    spend(on(9), 34.9, 'Deporte', 'Cuota del gimnasio');
    spend(on(12), between(52, 71), 'Suministros', 'Electricidad');
    for (const d of [4, 11, 18, 25]) spend(on(d), between(48, 86), 'Alimentación', 'Compra semanal');
    for (const d of [7, 15, 22]) spend(on(d), between(28, 47), 'Transporte', 'Gasolina');
    for (const d of [8, 14, 21, 27]) spend(on(d), between(14, i === 0 ? 88 : 36), 'Restaurantes', 'Cena fuera');
    spend(on(17), between(18, 55), 'Ocio', 'Entradas');
    if (on(28) <= today) movements.push({ kind: 'income', date: on(28), amount: 1780, category: 'Nómina', description: 'Nómina', accountId: bank.id });
    if (on(28) <= today) movements.push({ kind: 'transfer', date: on(28), amount: 250, category: 'Ahorro', description: 'Traspaso a ahorro', accountId: bank.id, toAccountId: savings.id });
  }
  movements.push(
    { kind: 'expense', date: addDays(today, -47), amount: 412, category: 'Transporte', description: 'Reparación del coche', accountId: bank.id, extraordinary: true },
    { kind: 'expense', date: addDays(today, 17), amount: 265, category: 'Impuestos', description: 'Impuesto de circulación', accountId: bank.id, extraordinary: true },
    { kind: 'expense', date: addDays(today, -1), amount: 74.9, category: 'Formación', description: 'Curso de árbitros', accountId: bank.id, status: 'planned' },
  );
  for (const x of movements) await add('transactions', x);

  for (const h of [
    { name: 'ETF MSCI World', symbol: 'IWDA', kind: 'etf', quantity: 42, unitPrice: 96.4, costTotal: 3480, growth: 0.012 },
    { name: 'Bitcoin', symbol: 'BTC', kind: 'crypto', quantity: 0.031, unitPrice: 78_400, costTotal: 1650, growth: 0.02 },
    { name: 'Oro físico', symbol: 'XAU', kind: 'metal', quantity: 0.5, unitPrice: 3310, costTotal: 1240, growth: 0.009 },
  ]) {
    const { growth, ...fields } = h;
    const row = await add('holdings', { ...fields, priceDate: addDays(today, h.kind === 'metal' ? -41 : -2) });
    const last = String(row.priceDate);
    const past = [];
    for (let w = 1, d = addDays(last, -14); d >= start; w += 1, d = addDays(d, -14)) {
      past.push({ holdingId: row.id, userId: ctx.userId, date: d, quantity: h.quantity, unitPrice: Math.round(h.unitPrice * (1 - growth) ** w * (0.975 + rnd() * 0.05) * 100) / 100 });
    }
    await db.insert(t.holdingValuations).values(past);
  }

  const opened = addDays(today, -125);
  await add('riskRules', { maxRiskPercent: 2, since: `${opened}T08:00` });
  await add('capital', { kind: 'opening', amount: 3000, at: `${opened}T08:00` });
  await add('capital', { kind: 'bonus', amount: 300, at: `${opened}T08:05`, notes: 'Bono de bienvenida del bróker.' });
  await add('capital', { kind: 'deposit', amount: 500, at: `${addDays(today, -70)}T09:00` });
  await add('capital', { kind: 'withdrawal', amount: 250, at: `${addDays(today, -20)}T09:00` });

  const setups = ['Ruptura de rango', 'Retroceso a media', 'Barrido de liquidez'];
  for (let n = 0, d = addDays(today, -118); d < today; d = addDays(d, 1)) {
    const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (wd === 0 || wd === 6 || rnd() < 0.42) continue;
    n += 1;
    const off = rnd() < 0.2;
    const win = rnd() < (off ? 0.3 : 0.52);
    const risk = off && rnd() < 0.4 ? 95 : 50;
    const hour = 9 + Math.floor(rnd() * 7);
    await add('trades', {
      symbol: ['NAS100', 'EURUSD', 'XAUUSD', 'NAS100'][n % 4], instrument: ['index', 'forex', 'commodity', 'index'][n % 4], direction: rnd() < 0.58 ? 'long' : 'short',
      setup: setups[n % 3], openedAt: `${d}T${String(hour).padStart(2, '0')}:${rnd() < 0.5 ? '10' : '40'}`, closedAt: `${d}T${String(hour + 1).padStart(2, '0')}:25`,
      riskAmount: risk, pnl: win ? Math.round(risk * (0.8 + rnd() * 1.7)) : -Math.round(risk * (0.7 + rnd() * 0.35)), fees: 2.4, followedPlan: !off,
      mistakes: off ? [['Entrada anticipada', 'Stop movido', 'Tamaño excesivo'][n % 3]!] : [], accountId: broker.id,
    });
  }
  await add('benchmarks', { name: 'Backtest de referencia (demo)', winRate: 51, profitFactor: 1.62, expectancyR: 0.31 });

  const teams = ['CB Laurel', 'Atlético Norte', 'Ribera BC', 'Escolapios', 'San Roque', 'UD Puerto', 'Olimpia', 'Valle Alto'];
  const saturday = addDays(weekStart(today), 5);
  for (let w = -14; w <= 3; w += 1) {
    const d = addDays(saturday, w * 7 + (w % 3 === 0 ? 1 : 0));
    const k = Math.abs(w);
    const done = d < today;
    const fee = [28, 34, 42][k % 3]!;
    const paid = done && d < addDays(today, -32);
    await add('matches', {
      homeTeam: teams[k % 8], awayTeam: teams[(k + 3) % 8], competition: ['Liga Autonómica', 'Copa Federación', 'Liga Escolar'][k % 3], category: ['Cadete', 'Júnior', 'Sénior'][k % 3],
      startsAt: `${d}T${['10:00', '12:15', '17:30'][k % 3]}`, status: done ? 'done' : 'scheduled', venue: ['Polideportivo Municipal', 'Pabellón Este'][k % 2], fee, travelAmount: [6.5, 11.2, 0][k % 3], travelKm: [24, 41, 0][k % 3],
      ...(done ? { selfRating: 6 + (k % 4) * 0.5 + (w > -6 ? 0.5 : 0), ...(k % 2 ? { assessorRating: w > -7 ? 7.6 : 7.1 } : {}), ...(k % 3 === 0 ? { mistakes: 'Colocación tardía en los contraataques.', learnings: 'Anticipar la transición en cuanto cambia la posesión.' } : {}) } : {}),
      ...(paid ? { paidAt: addDays(d, 24), accountId: bank.id } : {}),
    });
  }

  const app = await add('projects', { name: 'Tablón del club (demo)', kind: 'software', status: 'active', priority: 'high', startDate: addDays(today, -60), dueDate: addDays(today, 75), description: 'Aplicación para que el club publique horarios, cambios de pabellón y avisos.' });
  const game = await add('projects', { name: 'Isla de bolsillo (demo)', kind: 'game', status: 'active', priority: 'normal', startDate: addDays(today, -30), description: 'Videojuego corto de gestión de una isla. Sesiones de cinco minutos.' });
  const v1 = await add('milestones', { projectId: app.id, version: 'V0.1', title: 'Horarios públicos', status: 'done', dueDate: addDays(today, -20) });
  const v2 = await add('milestones', { projectId: app.id, version: 'V0.2', title: 'Avisos y cambios', status: 'active', dueDate: addDays(today, 12), notes: 'Avisos por equipo, historial de cambios y panel para el club.' });
  await add('milestones', { projectId: app.id, version: 'V1.0', title: 'Lanzamiento', status: 'planned', dueDate: addDays(today, 70) });
  const proto = await add('milestones', { projectId: game.id, version: 'V0.1', title: 'Prototipo jugable', status: 'active', dueDate: addDays(today, 30) });
  for (const k of [
    { title: 'Listado de horarios por equipo', status: 'done', projectId: app.id, milestoneId: v1.id }, { title: 'Filtro por pabellón', status: 'done', projectId: app.id, milestoneId: v1.id },
    { title: 'Panel para publicar avisos', status: 'doing', priority: 'high', dueDate: addDays(today, 3), projectId: app.id, milestoneId: v2.id, kind: 'feature' },
    { title: 'La hora sale mal al cambiar de huso', status: 'todo', priority: 'high', dueDate: addDays(today, -2), projectId: app.id, milestoneId: v2.id, kind: 'bug' },
    { title: 'Historial de cambios de cada partido', status: 'todo', dueDate: addDays(today, 9), projectId: app.id, milestoneId: v2.id, kind: 'feature' },
    { title: 'Bucle principal de recolección', status: 'done', projectId: game.id, milestoneId: proto.id }, { title: 'Diseñar las cinco primeras construcciones', status: 'todo', dueDate: addDays(today, 6), projectId: game.id, milestoneId: proto.id },
    { title: 'Presentar la declaración trimestral', status: 'todo', priority: 'high', dueDate: addDays(today, 5) }, { title: 'Repasar las faltas técnicas del último curso', status: 'todo', dueDate: addDays(today, 1) }, { title: 'Renovar la licencia de árbitro', status: 'todo', priority: 'low', dueDate: addDays(today, 24) },
  ]) await add('tasks', k);

  for (const o of [
    { name: 'Web para la escuela de pádel', kind: 'client', stage: 'proposal', value: 1450, cost: 280, probability: 60, nextAction: 'Enviar la propuesta revisada', nextActionDate: addDays(today, 1), contactName: 'Coordinación de la escuela' },
    { name: 'Gestión de turnos para una clínica', kind: 'client', stage: 'validating', value: 2600, cost: 700, probability: 30, nextAction: 'Reunión para ver el flujo actual', nextActionDate: addDays(today, 4) },
    { name: 'Plantillas de actas para clubes', kind: 'idea', stage: 'idea', value: 900, nextAction: 'Preguntar a tres clubes si pagarían', nextActionDate: addDays(today, -3) },
    { name: 'Mantenimiento web de la peña', kind: 'project', stage: 'won', value: 360, cost: 40, expectedDate: addDays(today, 18) },
    { name: 'Landing para una cafetería', kind: 'project', stage: 'won', value: 480, cost: 60, paidAt: addDays(today, -26), accountId: bank.id },
  ]) await add('opportunities', o);

  const sameSaturday = dayIn(new Date(), ctx.tz) <= saturday ? saturday : addDays(saturday, 7);
  for (const e of [
    { title: 'Entrenamiento físico', kind: 'sport', startsAt: `${today}T19:00`, endsAt: `${today}T20:15` }, { title: 'Revisión del plan de trading', kind: 'work', startsAt: `${today}T08:30`, endsAt: `${today}T09:00` },
    { title: 'Comida familiar', kind: 'personal', startsAt: `${sameSaturday}T13:00`, endsAt: `${sameSaturday}T16:00`, location: 'Casa' }, { title: 'Charla técnica de árbitros', kind: 'study', startsAt: `${addDays(today, 3)}T18:30`, endsAt: `${addDays(today, 3)}T20:00`, location: 'Federación' },
    { title: 'Dentista', kind: 'health', startsAt: `${addDays(today, 6)}T10:00` },
  ]) await add('events', e);

  for (const g of [
    { title: 'Colchón de seis meses', area: 'finance', priority: 'high', metric: 'liquid', startValue: 8000, target: 14_000, startDate: start, dueDate: addDays(today, 150) },
    { title: 'Arbitrar 30 partidos', area: 'refereeing', metric: 'matches_done', startValue: 0, target: 30, startDate: addDays(today, -100), dueDate: addDays(today, 90) },
    { title: 'Sumar 20 R siguiendo el plan', area: 'trading', metric: 'trading_r', startValue: 0, target: 20, startDate: addDays(today, -110), dueDate: addDays(today, 60) },
    { title: 'Leer 12 libros', area: 'personal', priority: 'low', metric: 'manual', startValue: 0, target: 12, currentValue: 4, startDate: addDays(today, -200), dueDate: addDays(today, 160) },
  ]) await add('goals', g);

  for (const [name, weeklyTarget, p] of [['Entrenar', 4, 0.6], ['Repasar el diario de trading', 5, 0.72], ['Leer 20 minutos', 5, 0.5]] as const) {
    const h = await add('habits', { name, weeklyTarget });
    const days = Array.from({ length: 42 }, (_, i) => addDays(today, -i)).filter(() => rnd() < p);
    if (days.length) await db.insert(t.habitLogs).values(days.map((date) => ({ habitId: h.id, userId: ctx.userId, date })));
  }
}
