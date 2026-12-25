import 'server-only';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { env } from '../env';
import * as schema from './schema';

export type Db = PostgresJsDatabase<typeof schema>;
/** Conexión o transacción en curso. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0] | Db;

// En desarrollo el módulo se recarga: se reutiliza la conexión para no agotar el servidor.
const store = globalThis as unknown as { __kirikiDb?: { db: Db; sql: postgres.Sql } };

function connect() {
  const sql = postgres(env().DATABASE_URL, { max: 20, onnotice: () => {} });
  return { sql, db: drizzle(sql, { schema }) };
}
const instance = () => (store.__kirikiDb ??= connect());

/** Se conecta en el primer uso: compilar no necesita base de datos. */
export const db: Db = new Proxy({} as Db, {
  get: (_, prop) => {
    const target = instance().db;
    const value = Reflect.get(target, prop) as unknown;
    return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
  },
});
let nesting = 0;
const line: (() => void)[] = [];
const MAX_NESTED = 5;
/**
 * Transacciones que, mientras duran, hacen consultas por otra conexión. Se limitan para que nunca ocupen
 * todas las conexiones a la vez esperando una que no va a quedar libre.
 */
export async function nested<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (nesting >= MAX_NESTED) await new Promise<void>((r) => { line.push(r); });
  else nesting += 1;
  try {
    return await db.transaction(fn);
  } finally {
    const next = line.shift();
    if (next) next();
    else nesting -= 1;
  }
}

export const closeDb = async () => {
  await store.__kirikiDb?.sql.end();
  store.__kirikiDb = undefined;
};
export * as t from './schema';
