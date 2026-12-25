import 'server-only';
import { Cron } from 'croner';
import { and, eq, getTableColumns, isNull, or, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { CAPITAL_KINDS, ENTITIES, entitySchema, type EntityKey } from '@/domain/entities';
import { fold, number } from '@/domain/format';
import { toCron, type Schedule } from '@/domain/schedule';
import { dayIn, zonedToDate } from '@/domain/time';
import { db, t, type Tx } from '../db';
import { AppError, notFound } from '../errors';
import { fieldErrors } from '../validation';
import { logActivity, type Ctx } from './activity';
import { clearLedger, syncMatch, syncOpportunity, syncTrade } from './ledger';
import { fillSnapshots, snapshotFor } from './trading';

const TABLES = {
  accounts: t.accounts, transactions: t.transactions, recurring: t.recurring, holdings: t.holdings, trades: t.trades,
  capital: t.capitalMovements, riskRules: t.riskRules, benchmarks: t.benchmarks, matches: t.matches, projects: t.projects, milestones: t.milestones, tasks: t.tasks,
  opportunities: t.opportunities, events: t.events, goals: t.goals, habits: t.habits, memories: t.memories, automations: t.automations,
} satisfies Record<EntityKey, PgTable>;

type AnyTable = typeof t.accounts;
export type Row = Record<string, unknown> & { id: string };
/** Todas las tablas comparten id, userId y updatedAt; aquí se tratan como una sola forma. */
const tableOf = (key: EntityKey) => TABLES[key] as unknown as AnyTable;

export function titleOf(key: EntityKey, row: Row): string {
  if (key === 'matches') return `${row.homeTeam} – ${row.awayTeam}`;
  if (key === 'transactions') return String(row.description || row.category);
  if (key === 'capital') return CAPITAL_KINDS[row.kind as keyof typeof CAPITAL_KINDS];
  if (key === 'riskRules') return `Riesgo máximo del ${number(row.maxRiskPercent as number)} %`;
  return String(row[ENTITIES[key].titleField] ?? '').slice(0, 120);
}

/** Vacíos a null, valores por defecto, validación, zona horaria y referencias propias. */
async function parse(ctx: Ctx, key: EntityKey, raw: unknown, mode: 'create' | 'update', current?: Row): Promise<Record<string, unknown>> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new AppError(422, 'Los datos no tienen el formato esperado.');
  const def = ENTITIES[key];
  const input: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) if (v !== undefined) input[k] = typeof v === 'string' && v.trim() === '' ? null : v;
  for (const [name, f] of Object.entries(def.fields)) {
    if (mode === 'create' && (input[name] === undefined || input[name] === null) && f.default !== undefined) {
      const now = new Date();
      input[name] = f.default !== 'today' ? f.default : f.type === 'datetime' ? now.toISOString() : dayIn(now, ctx.tz);
    }
    const missing = mode === 'create' ? input[name] === undefined || input[name] === null : input[name] === null;
    if (f.required && missing) errors[name] = 'Este dato es obligatorio.';
    // Un campo oculto por otro no conserva un valor que ya no aplica.
    if (f.showIf && !f.showIf.in.includes((input[f.showIf.field] ?? current?.[f.showIf.field]) as string) && name in input) {
      if (f.default === undefined || f.type === 'ref') input[name] = null;
    }
    if (mode === 'update' && input[name] === null && f.default !== undefined && !f.required) delete input[name];
  }
  if (Object.keys(errors).length) throw new AppError(422, 'Faltan datos obligatorios.', errors);
  const r = entitySchema(key, mode).safeParse(input);
  if (!r.success) throw new AppError(422, 'Revisa los datos marcados.', fieldErrors(r.error));
  const values: Record<string, unknown> = { ...r.data };
  for (const [name, f] of Object.entries(def.fields)) {
    const v = values[name];
    if (v === null || v === undefined) continue;
    if (f.type === 'datetime') {
      const s = String(v);
      const d = /(Z|[+-]\d{2}:\d{2})$/.test(s) ? new Date(s) : zonedToDate(s, ctx.tz);
      if (Number.isNaN(d.getTime())) throw new AppError(422, 'Revisa los datos marcados.', { [name]: 'La fecha no es válida.' });
      values[name] = d;
    }
    // Solo se comprueba lo que cambia: editar otra cosa de un registro antiguo no debe fallar por esto.
    const same = current && (values[name] instanceof Date ? (current[name] as Date | null)?.getTime() === (values[name] as Date).getTime() : current[name] === values[name]);
    if (f.past && !same && (values[name] instanceof Date ? (values[name] as Date).getTime() > Date.now() + 60_000 : f.type === 'date' && String(v) > dayIn(new Date(), ctx.tz))) {
      throw new AppError(422, f.past, { [name]: f.past });
    }
    if (f.type === 'ref' && !(await exists(ctx, f.entity, String(v)))) {
      throw new AppError(422, 'Revisa los datos marcados.', { [name]: 'Ese elemento ya no existe.' });
    }
  }
  const next = { ...current, ...values };
  const bad = def.check?.(next) ?? (await checkRelations(ctx, key, next, values));
  if (bad) throw new AppError(422, bad[1], { [bad[0]]: bad[1] });
  return values;
}

/** Reglas que dependen de otro registro. */
async function checkRelations(ctx: Ctx, key: EntityKey, next: Record<string, unknown>, values: Record<string, unknown>): Promise<[string, string] | null> {
  if (key === 'transactions' && next.recurringId) {
    const r = await getRecord(ctx, 'recurring', String(next.recurringId));
    if (r.kind !== next.kind) return ['recurringId', `Ese fijo es un ${r.kind === 'income' ? 'ingreso' : 'gasto'}. Elige uno del mismo tipo.`];
  }
  if (key === 'tasks' && next.milestoneId && ('milestoneId' in values || 'projectId' in values)) {
    const m = await getRecord(ctx, 'milestones', String(next.milestoneId));
    if (m.projectId !== next.projectId) return ['milestoneId', 'Esa versión es de otro proyecto.'];
  }
  return null;
}

async function exists(ctx: Ctx, key: EntityKey, id: string): Promise<boolean> {
  const table = tableOf(key);
  const [row] = await db.select({ id: table.id }).from(table).where(and(eq(table.id, id), eq(table.userId, ctx.userId)));
  return !!row;
}

export function nextRun(s: Schedule, tz: string, after = new Date()): Date | null {
  return new Cron(toCron(s), { timezone: tz, paused: true }).nextRun(after);
}

/** Valores derivados que se calculan antes de guardar. */
function derive(ctx: Ctx, key: EntityKey, values: Record<string, unknown>, current?: Row): Record<string, unknown> {
  const next = { ...current, ...values };
  if (key === 'tasks' && 'status' in values) {
    values.completedAt = next.status === 'done' ? (current?.completedAt ?? new Date()) : null;
  }
  // Lo que aún no ha llegado no está hecho, lo diga quien lo diga.
  if (key === 'transactions' && String(next.date) > dayIn(new Date(), ctx.tz)) values.status = 'planned';
  if (key === 'trades' && typeof values.symbol === 'string') values.symbol = values.symbol.toUpperCase();
  if (key === 'memories') {
    if (next.kind === 'short' && !next.expiresAt) values.expiresAt = new Date(Date.now() + 7 * 86_400_000);
    if (next.kind !== 'short') values.expiresAt = null;
    // Lo que edita el usuario pasa a ser un hecho confirmado por él.
    if (ctx.actor.type === 'user') values.status = 'confirmed';
  }
  if (key === 'automations') values.nextRunAt = next.enabled ? nextRun(next as unknown as Schedule, ctx.tz) : null;
  return values;
}

/** Valores que se leen de otros registros dentro de la misma transacción. */
async function complete(tx: Tx, ctx: Ctx, key: EntityKey, values: Record<string, unknown>, current?: Row): Promise<void> {
  const next = { ...current, ...values };
  if (key === 'transactions' && (next.kind === 'expense' || next.kind === 'income') && !next.recurringId && !next.extraordinary && next.description) {
    // Mismo concepto que un fijo: se enlaza solo. Quitar el enlace a mano se respeta.
    const same = await tx.select({ id: t.recurring.id, name: t.recurring.name }).from(t.recurring)
      .where(and(eq(t.recurring.userId, ctx.userId), eq(t.recurring.kind, String(next.kind)), eq(t.recurring.active, true)));
    const match = same.filter((r) => fold(r.name) === fold(String(next.description)));
    if (match.length === 1 && (!current || (values.description !== undefined && values.description !== current.description))) values.recurringId = match[0]!.id;
  }
  if (key === 'trades') {
    const moved = current && values.openedAt instanceof Date && (current.openedAt as Date).getTime() !== values.openedAt.getTime();
    const untouched = (f: string) => !(f in values) || values[f] === current?.[f] || values[f] === null;
    const [byHand, limitByHand] = [!untouched('capitalAtOpen'), !untouched('riskLimitAtOpen')];
    if (!current || moved || (next.capitalAtOpen === null && next.riskLimitAtOpen === null)) {
      const s = await snapshotFor(tx, ctx.userId, next.openedAt as Date, current?.id);
      if (!byHand) values.capitalAtOpen = s.capitalAtOpen;
      if (!limitByHand) values.riskLimitAtOpen = byHand ? null : s.riskLimitAtOpen;
    }
  }
}

async function afterWrite(tx: Tx, ctx: Ctx, key: EntityKey, row: Row, created: boolean): Promise<void> {
  if (key === 'matches') await syncMatch(tx, ctx, row as never);
  if (key === 'trades') await syncTrade(tx, ctx, row as never);
  if (key === 'opportunities') await syncOpportunity(tx, ctx, row as never);
  if (key === 'capital' || key === 'riskRules') await fillSnapshots(tx, ctx.userId);
  if (key === 'recurring' && created) {
    // Los pagos ya apuntados con ese mismo concepto pasan a ser del fijo: así no cuentan también como gasto variable.
    await tx.update(t.transactions).set({ recurringId: row.id }).where(and(
      eq(t.transactions.userId, ctx.userId), eq(t.transactions.kind, String(row.kind)), eq(t.transactions.sourceModule, 'manual'), isNull(t.transactions.recurringId), eq(t.transactions.extraordinary, false),
      sql`lower(unaccent(trim(${t.transactions.description}))) = lower(unaccent(trim(${String(row.name)})))`,
    ));
  }
  if (key === 'holdings') {
    const h = row as unknown as typeof t.holdings.$inferSelect;
    const v = { quantity: h.quantity, unitPrice: h.unitPrice };
    await tx.insert(t.holdingValuations).values({ holdingId: h.id, userId: ctx.userId, date: h.priceDate, ...v })
      .onConflictDoUpdate({ target: [t.holdingValuations.holdingId, t.holdingValuations.date], set: v });
  }
}

function friendly(e: unknown): never {
  const cause = (e as { cause?: { code?: string } }).cause ?? (e as { code?: string });
  if (cause?.code === '23505') throw new AppError(409, 'Ya hay un dato con ese nombre. Edítalo en lugar de crear otro.', { factKey: 'Ya existe.' });
  if (cause?.code === '23503') throw new AppError(409, 'Tiene movimientos asociados. Archívala en lugar de eliminarla.');
  throw e;
}

/** Los apuntes que llegan de otro módulo se corrigen allí. */
function assertEditable(key: EntityKey, row: Row): void {
  if (key === 'transactions' && row.sourceModule !== 'manual') {
    throw new AppError(409, 'Este apunte viene de otro módulo. Modifica el registro de origen y se actualizará solo.');
  }
}

export async function getRecord(ctx: Pick<Ctx, 'userId'>, key: EntityKey, id: string): Promise<Row> {
  const table = tableOf(key);
  const [row] = await db.select().from(table).where(and(eq(table.id, id), eq(table.userId, ctx.userId)));
  if (!row) throw notFound(`Ese elemento (${ENTITIES[key].one})`);
  return row as unknown as Row;
}

/**
 * `id` lo propone el navegador: si la conexión se corta antes de recibir la respuesta, repetir el envío no duplica el registro.
 * `tx` permite que quien llama guarde algo más en la misma transacción (el motor de agentes, su recibo).
 */
export async function createRecord(ctx: Ctx, key: EntityKey, raw: unknown, base: Tx = db, id?: string): Promise<Row> {
  if (id && (await exists(ctx, key, id))) return getRecord(ctx, key, id);
  const values = derive(ctx, key, await parse(ctx, key, raw, 'create'));
  const table = tableOf(key);
  return base.transaction(async (tx) => {
    await complete(tx, ctx, key, values);
    const [row] = await tx.insert(table).values({ ...values, ...(id ? { id } : {}), userId: ctx.userId } as never).onConflictDoNothing({ target: table.id }).returning();
    // El mismo envío ha llegado dos veces a la vez: vale el primero.
    if (!row) return getRecord(ctx, key, id!);
    const r = row as unknown as Row;
    await afterWrite(tx, ctx, key, r, true);
    await logActivity(ctx, { action: 'create', entity: key, entityId: r.id, summary: titleOf(key, r) }, tx);
    return r;
  }).catch(friendly);
}

export async function updateRecord(ctx: Ctx, key: EntityKey, id: string, raw: unknown, base: Tx = db): Promise<Row> {
  const current = await getRecord(ctx, key, id);
  assertEditable(key, current);
  const values = derive(ctx, key, await parse(ctx, key, raw, 'update', current), current);
  const table = tableOf(key);
  return base.transaction(async (tx) => {
    await complete(tx, ctx, key, values, current);
    const [row] = await tx.update(table).set({ ...values, updatedAt: new Date() } as never)
      .where(and(eq(table.id, id), eq(table.userId, ctx.userId))).returning();
    if (!row) throw notFound();
    const r = row as unknown as Row;
    await afterWrite(tx, ctx, key, r, false);
    const what = key === 'tasks' && values.status === 'done' && current.status !== 'done' ? 'complete' : 'update';
    await logActivity(ctx, { action: what, entity: key, entityId: id, summary: titleOf(key, r) }, tx);
    return r;
  }).catch(friendly);
}

export async function deleteRecord(ctx: Ctx, key: EntityKey, id: string, base: Tx = db): Promise<void> {
  const current = await getRecord(ctx, key, id);
  assertEditable(key, current);
  const table = tableOf(key);
  await base.transaction(async (tx) => {
    await clearLedger(tx, ctx, id);
    await tx.delete(table).where(and(eq(table.id, id), eq(table.userId, ctx.userId)));
    // De un recuerdo borrado no queda copia en el historial.
    if (key === 'memories') {
      await tx.delete(t.activity).where(and(eq(t.activity.userId, ctx.userId), eq(t.activity.entityId, id)));
      await logActivity(ctx, { action: 'delete', entity: key, summary: 'Recuerdo eliminado' }, tx);
    } else {
      await logActivity(ctx, { action: 'delete', entity: key, entityId: id, summary: titleOf(key, current) }, tx);
    }
  }).catch(friendly);
}

/** Opciones para los campos que apuntan a otra entidad. */
export async function refOptions(userId: string): Promise<Partial<Record<EntityKey, { id: string; label: string; parent?: string; kind?: string }[]>>> {
  const [accounts, projects, milestones, recurring] = await Promise.all([
    db.select({ id: t.accounts.id, label: t.accounts.name }).from(t.accounts)
      .where(and(eq(t.accounts.userId, userId), eq(t.accounts.archived, false))).orderBy(t.accounts.name),
    db.select({ id: t.projects.id, label: t.projects.name }).from(t.projects).where(eq(t.projects.userId, userId)).orderBy(t.projects.name),
    db.select({ id: t.milestones.id, title: t.milestones.title, version: t.milestones.version, parent: t.milestones.projectId })
      .from(t.milestones).where(eq(t.milestones.userId, userId)).orderBy(t.milestones.createdAt),
    db.select({ id: t.recurring.id, label: t.recurring.name, kind: t.recurring.kind }).from(t.recurring).where(and(eq(t.recurring.userId, userId), eq(t.recurring.active, true))).orderBy(t.recurring.name),
  ]);
  return { accounts, projects, recurring, milestones: milestones.map((m) => ({ id: m.id, parent: m.parent, label: [m.version, m.title].filter(Boolean).join(', ') })) };
}

/** Búsqueda global en los campos de texto de cada entidad, sin distinguir tildes. */
export async function searchRecords(userId: string, q: string, limit = 5): Promise<{ entity: EntityKey; id: string; title: string; href: string }[]> {
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const searchable: [EntityKey, string[]][] = [
    ['projects', ['name', 'description']], ['tasks', ['title', 'notes']], ['matches', ['homeTeam', 'awayTeam', 'competition', 'venue']],
    ['trades', ['symbol', 'setup', 'notes']], ['transactions', ['description', 'category']], ['opportunities', ['name', 'contactName', 'notes']],
    ['events', ['title', 'location']], ['goals', ['title']], ['holdings', ['name', 'symbol']], ['accounts', ['name']], ['memories', ['content', 'factKey']],
  ];
  const found = await Promise.all(searchable.map(async ([key, fields]) => {
    const table = tableOf(key);
    const cols = getTableColumns(TABLES[key] as PgTable);
    const rows = await db.select().from(table)
      .where(and(eq(table.userId, userId), or(...fields.map((f) => sql`unaccent(${cols[f]}) ilike unaccent(${like})`))))
      .orderBy(sql`${table.updatedAt} desc`).limit(limit);
    return (rows as unknown as Row[]).map((r) => ({
      entity: key, id: r.id, title: titleOf(key, r), href: key === 'projects' ? `/proyectos/${r.id}` : `${ENTITIES[key].href}${ENTITIES[key].href.includes('?') ? '&' : '?'}abrir=${r.id}`,
    }));
  }));
  return found.flat();
}
