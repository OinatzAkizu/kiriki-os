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
  const sql = postgres(env().DATABASE_URL, { max: 15, onnotice: () => {} });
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
export const closeDb = async () => {
  await store.__kirikiDb?.sql.end();
  store.__kirikiDb = undefined;
};
export * as t from './schema';
