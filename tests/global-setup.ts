import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

/** Base de datos aparte: se vacía en cada ejecución. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgres://kiriki:kiriki@localhost:5432/kiriki_test';
  if (!/test/.test(new URL(url).pathname)) throw new Error('La base de datos de pruebas debe llevar "test" en el nombre.');
  Object.assign(process.env, { DATABASE_URL: url, KIRIKI_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'), KIRIKI_ALLOW_SIGNUPS: 'true', KIRIKI_ALLOW_PRIVATE_AI_HOSTS: 'true' });
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql`drop schema if exists public cascade`;
  await sql`drop schema if exists drizzle cascade`;
  await sql`create schema public`;
  await migrate(drizzle(sql), { migrationsFolder: './drizzle' });
  await sql.end();
}
