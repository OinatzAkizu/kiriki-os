import 'server-only';
import { Cron } from 'croner';
import { and, eq, getTableColumns, or, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { ENTITIES, entitySchema, type EntityKey } from '@/domain/entities';
import { toCron, type Schedule } from '@/domain/schedule';
import { dayIn, zonedToDate } from '@/domain/time';
import { db, t, type Tx } from '../db';
import { AppError, notFound } from '../errors';
import { fieldErrors } from '../validation';
import { logActivity, type Ctx } from './activity';
import { clearLedger, syncMatch, syncOpportunity, syncTrade } from './ledger';

const TABLES = {
  accounts: t.accounts, transactions: t.transactions, recurring: t.recurring, holdings: t.holdings, trades: t.trades,
  benchmarks: t.benchmarks, matches: t.matches, projects: t.projects, milestones: t.milestones, tasks: t.tasks,
  opportunities: t.opportunities, events: t.events, goals: t.goals, habits: t.habits, memories: t.memories, automations: t.automations,
} satisfies Record<EntityKey, PgTable>;

type AnyTable = typeof t.accounts;
export type Row = Record<string, unknown> & { id: string; isDemo?: boolean };
/** Las 16 tablas comparten id, userId y updatedAt; aquí se tratan como una sola forma. */
const tableOf = (key: EntityKey) => TABLES[key] as unknown as AnyTable;

export function titleOf(key: EntityKey, row: Row): string {
  if (key === 'matches') return `${row.homeTeam} – ${row.awayTeam}`;
  if (key === 'transactions') return String(row.description || row.category);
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
    if (f.type === 'ref' && !(await exists(ctx, f.entity, String(v)))) {
      throw new AppError(422, 'Revisa los datos marcados.', { [name]: 'Ese elemento ya no existe.' });
    }
  }
  const bad = def.check?.({ ...current, ...values });
  if (bad) throw new AppError(422, bad[1], { [bad[0]]: bad[1] });
  return values;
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

async function afterWrite(tx: Tx, ctx: Ctx, key: EntityKey, row: Row): Promise<void> {
  if (key === 'matches') await syncMatch(tx, ctx, row as never);
  if (key === 'trades') await syncTrade(tx, ctx, row as never);
  if (key === 'opportunities') await syncOpportunity(tx, ctx, row as never);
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

export async function createRecord(ctx: Ctx, key: EntityKey, raw: unknown, extra: Record<string, unknown> = {}): Promise<Row> {
  const values = derive(ctx, key, { ...(await parse(ctx, key, raw, 'create')), ...extra });
  const table = tableOf(key);
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(table).values({ ...values, userId: ctx.userId } as never).returning();
    const r = row as unknown as Row;
    await afterWrite(tx, ctx, key, r);
    if (!r.isDemo) await logActivity(ctx, { action: 'create', entity: key, entityId: r.id, summary: titleOf(key, r) }, tx);
    return r;
  }).catch(friendly);
}

export async function updateRecord(ctx: Ctx, key: EntityKey, id: string, raw: unknown): Promise<Row> {
  const current = await getRecord(ctx, key, id);
  assertEditable(key, current);
  const values = derive(ctx, key, await parse(ctx, key, raw, 'update', current), current);
  const table = tableOf(key);
  return db.transaction(async (tx) => {
    const [row] = await tx.update(table).set({ ...values, updatedAt: new Date() } as never)
      .where(and(eq(table.id, id), eq(table.userId, ctx.userId))).returning();
    if (!row) throw notFound();
    const r = row as unknown as Row;
    await afterWrite(tx, ctx, key, r);
    const what = key === 'tasks' && values.status === 'done' && current.status !== 'done' ? 'complete' : 'update';
    await logActivity(ctx, { action: what, entity: key, entityId: id, summary: titleOf(key, r) }, tx);
    return r;
  }).catch(friendly);
}

export async function deleteRecord(ctx: Ctx, key: EntityKey, id: string): Promise<void> {
  const current = await getRecord(ctx, key, id);
  assertEditable(key, current);
  const table = tableOf(key);
  await db.transaction(async (tx) => {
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
export async function refOptions(userId: string): Promise<Partial<Record<EntityKey, { id: string; label: string; parent?: string }[]>>> {
  const [accounts, projects, milestones] = await Promise.all([
    db.select({ id: t.accounts.id, label: t.accounts.name }).from(t.accounts)
      .where(and(eq(t.accounts.userId, userId), eq(t.accounts.archived, false))).orderBy(t.accounts.name),
    db.select({ id: t.projects.id, label: t.projects.name }).from(t.projects).where(eq(t.projects.userId, userId)).orderBy(t.projects.name),
    db.select({ id: t.milestones.id, title: t.milestones.title, version: t.milestones.version, parent: t.milestones.projectId })
      .from(t.milestones).where(eq(t.milestones.userId, userId)).orderBy(t.milestones.createdAt),
  ]);
  return { accounts, projects, milestones: milestones.map((m) => ({ id: m.id, parent: m.parent, label: [m.version, m.title].filter(Boolean).join(' · ') })) };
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
