import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Actualiza una base de la V0.1 con datos reales y de demostración mezclados, como la que puede tener cualquier instalación.
 * Usa una base de datos propia que se crea y se borra aquí.
 */
const base = new URL(process.env.TEST_DATABASE_URL ?? 'postgres://kiriki:kiriki@localhost:5432/kiriki_test');
const name = `${base.pathname.slice(1)}_migracion`;
const url = Object.assign(new URL(base), { pathname: `/${name}` }).href;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, BANK, DEMO_BANK, DEMO_APP, RENT, OLD_TRADE] = [1, 2, 3, 4, 5, 6].map(id) as [string, string, string, string, string, string];
let sql: postgres.Sql;

beforeAll(async () => {
  const admin = postgres(base.href, { max: 1, onnotice: () => {} });
  await admin.unsafe(`drop database if exists "${name}"`);
  await admin.unsafe(`create database "${name}"`);
  await admin.end();
  sql = postgres(url, { max: 1, onnotice: () => {} });

  // Solo la migración inicial: el esquema exacto que publicó la V0.1.
  const dir = mkdtempSync(join(tmpdir(), 'kiriki-v01-'));
  cpSync('drizzle/0000_inicial.sql', join(dir, '0000_inicial.sql'));
  const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')) as { entries: unknown[] };
  cpSync('drizzle/meta', join(dir, 'meta'), { recursive: true });
  writeFileSync(join(dir, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: journal.entries.slice(0, 1) }));
  await migrate(drizzle(sql), { migrationsFolder: dir });
  rmSync(dir, { recursive: true });

  await sql.unsafe(`
    insert into users (id, email, name, password_hash, preferences) values ('${ANA}', 'ana@example.com', 'Ana', 'x', '{"theme":"light","tradingCapital":5000,"maxRiskPercent":1.5}'), ('${id(9)}', 'leo@example.com', 'Leo', 'x', '{}');
    insert into accounts (id, user_id, is_demo, name, kind, opening_balance, opening_date) values
      ('${BANK}', '${ANA}', false, 'Mi banco', 'bank', 1000, '2026-01-01'), ('${DEMO_BANK}', '${ANA}', true, 'Cuenta nómina (demo)', 'bank', 2840, '2025-08-01');
    insert into recurring (id, user_id, name, kind, amount, category, day_of_month, created_at) values ('${RENT}', '${ANA}', 'Alquiler', 'expense', 700, 'Vivienda', 1, '2026-02-10');
    insert into transactions (user_id, is_demo, account_id, date, kind, amount, category, description) values
      ('${ANA}', false, '${BANK}', '2026-03-01', 'expense', 700, 'Vivienda', 'alquiler'),
      ('${ANA}', false, '${BANK}', '2026-03-02', 'expense', 700, 'Vivienda', 'Avería'),
      ('${ANA}', false, '${BANK}', '2999-01-01', 'expense', 50, 'Ocio', 'Concierto'),
      ('${ANA}', false, '${DEMO_BANK}', '2026-03-05', 'expense', 33, 'Comida', 'Mío en la cuenta ficticia'),
      ('${ANA}', true, '${DEMO_BANK}', '2026-03-06', 'income', 1780, 'Nómina', 'Nómina'),
      ('${ANA}', true, '${BANK}', '2026-03-07', 'expense', 12, 'Ocio', 'Ficticio en mi banco');
    insert into projects (id, user_id, is_demo, name, kind) values ('${DEMO_APP}', '${ANA}', true, 'App ficticia', 'software');
    insert into milestones (user_id, is_demo, project_id, title) values ('${ANA}', false, '${DEMO_APP}', 'Mi versión'), ('${ANA}', true, '${DEMO_APP}', 'Versión ficticia');
    insert into tasks (user_id, is_demo, title, project_id) values ('${ANA}', false, 'Mi tarea', '${DEMO_APP}'), ('${ANA}', true, 'Tarea ficticia', '${DEMO_APP}');
    insert into matches (user_id, is_demo, starts_at, competition, home_team, away_team, role, fee, account_id) values ('${ANA}', false, '2026-02-01', 'Liga', 'A', 'B', 'main', 40, '${DEMO_BANK}'), ('${ANA}', true, '2026-02-01', 'Liga', 'Ficticio', 'B', 'main', 64, null);
    insert into trades (id, user_id, symbol, instrument, direction, opened_at, risk_amount, account_id) values ('${OLD_TRADE}', '${ANA}', 'NAS100', 'index', 'long', '2026-02-01', 200, '${BANK}');
    insert into tasks (user_id, title) values ('${id(9)}', 'De Leo');
  `);
  await migrate(drizzle(sql), { migrationsFolder: './drizzle' });
}, 60_000);

afterAll(async () => {
  await sql?.end();
  const admin = postgres(base.href, { max: 1, onnotice: () => {} });
  await admin.unsafe(`drop database if exists "${name}"`);
  await admin.end();
});

const names = async (table: string, column: string, user: string) => (await sql.unsafe(`select ${column} as v from ${table} where user_id = $1`, [user])).map((r) => r.v as string).sort();
const demoId = async () => (await sql`select id from users where demo_of = ${ANA}`)[0]!.id as string;

describe('actualizar una base de la V0.1', () => {
  it('conserva todo lo real y saca lo ficticio a su propio entorno', async () => {
    const env = await demoId();
    expect(await names('transactions', 'description', ANA)).toEqual(['alquiler', 'Avería', 'Concierto', 'Mío en la cuenta ficticia'].sort());
    expect(await names('transactions', 'description', env)).toEqual(['Ficticio en mi banco', 'Nómina']);
    expect([await names('matches', 'home_team', ANA), await names('matches', 'home_team', env)]).toEqual([['A'], ['Ficticio']]);
    expect([await names('tasks', 'title', ANA), await names('tasks', 'title', env)]).toEqual([['Mi tarea'], ['Tarea ficticia']]);
    expect(await names('tasks', 'title', id(9))).toEqual(['De Leo']);
  });

  it('un saldo o un proyecto ficticio nunca pasa a ser real', async () => {
    expect((await sql`select name, opening_balance::float as saldo from accounts where user_id = ${ANA} order by name`).map((r) => ({ ...r }))).toEqual([{ name: 'Cuenta por revisar', saldo: 0 }, { name: 'Mi banco', saldo: 1000 }]);
    expect(await names('projects', 'name', ANA)).toEqual(['Proyecto por revisar']);
    expect(await names('milestones', 'title', ANA)).toEqual(['Mi versión']);
  });

  it('ninguna referencia cruza entre los dos entornos', async () => {
    for (const [table, column, target] of [['transactions', 'account_id', 'accounts'], ['transactions', 'to_account_id', 'accounts'], ['transactions', 'recurring_id', 'recurring'], ['matches', 'account_id', 'accounts'], ['trades', 'account_id', 'accounts'], ['tasks', 'project_id', 'projects'], ['milestones', 'project_id', 'projects']]) {
      const rows = await sql.unsafe(`select x.id from ${table} x join ${target} y on y.id = x.${column} where x.user_id <> y.user_id`);
      expect(rows, `${table}.${column}`).toHaveLength(0);
    }
  });

  it('lo futuro queda previsto y solo se enlaza el pago con el mismo concepto', async () => {
    const rows = await sql`select description, status, recurring_id from transactions where user_id = ${ANA}`;
    const of = (d: string) => rows.find((r) => r.description === d)!;
    expect([of('Concierto').status, of('alquiler').status]).toEqual(['planned', 'posted']);
    expect([of('alquiler').recurring_id, of('Avería').recurring_id]).toEqual([RENT, null]);
    expect((await sql`select start_date::text as d from recurring where id = ${RENT}`)[0]!.d).toBe('2026-02-10');
  });

  it('el capital de la V0.1 vale desde hoy y no juzga operaciones anteriores', async () => {
    expect((await sql`select kind, amount::float as a, at > now() - interval '1 hour' as hoy from capital_movements where user_id = ${ANA}`).map((r) => ({ ...r }))).toEqual([{ kind: 'opening', a: 5000, hoy: true }]);
    expect((await sql`select max_risk_percent::float as p from risk_rules where user_id = ${ANA}`)[0]!.p).toBe(1.5);
    expect({ ...(await sql`select capital_at_open, risk_limit_at_open from trades where id = ${OLD_TRADE}`)[0] }).toEqual({ capital_at_open: null, risk_limit_at_open: null });
    expect((await sql`select preferences from users where id = ${ANA}`)[0]!.preferences).toEqual({ theme: 'light' });
  });

  it('volver a arrancar no cambia nada', async () => {
    const count = async () => (await sql`select (select count(*) from users) || '/' || (select count(*) from transactions) || '/' || (select count(*) from accounts) as n`)[0]!.n;
    const before = await count();
    await migrate(drizzle(sql), { migrationsFolder: './drizzle' });
    expect(await count()).toBe(before);
  });
});
