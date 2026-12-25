import 'server-only';
import { hash, verify } from '@node-rs/argon2';
import { and, count, eq, getTableColumns, gt, lt, sql } from 'drizzle-orm';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { alias } from 'drizzle-orm/pg-core';
import { cache } from 'react';
import { z } from 'zod';
import type { Preferences } from '@/domain/preferences';
import { isTimezone } from '@/domain/time';
import { randomToken, sha256 } from './crypto';
import { db, t } from './db';
import { env } from './env';
import { AppError } from './errors';

export interface User {
  id: string; email: string; name: string; timezone: string; currency: string; preferences: Preferences;
  /** Titular de la cuenta. Coincide con `id` salvo en la demostración. */
  ownerId: string;
  demo: boolean;
  /** Huella de la sesión desde la que se pide. */
  sessionId: string;
}

const COOKIE = 'kiriki_session';
const DAYS = 30;
const MAX_ATTEMPTS = 8;
const WINDOW_MINUTES = 15;

// Parámetros recomendados por OWASP para argon2id.
const ARGON = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Escribe un correo válido.')),
  password: z.string().min(1, 'Escribe tu contraseña.').max(200),
});
export const passwordSchema = z.string().min(10, 'Usa al menos 10 caracteres.').max(200);
export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Escribe tu nombre.').max(80),
  email: credentialsSchema.shape.email,
  password: passwordSchema,
  timezone: z.string().refine(isTimezone).catch('Europe/Madrid'),
});

export async function signupsOpen(): Promise<boolean> {
  if (env().KIRIKI_ALLOW_SIGNUPS) return true;
  const [r] = await db.select({ n: count() }).from(t.users);
  return (r?.n ?? 0) === 0;
}

async function throttle(key: string): Promise<void> {
  const since = new Date(Date.now() - WINDOW_MINUTES * 60_000);
  await db.delete(t.authAttempts).where(lt(t.authAttempts.createdAt, since));
  const [r] = await db.select({ n: count() }).from(t.authAttempts)
    .where(and(eq(t.authAttempts.key, key), gt(t.authAttempts.createdAt, since)));
  if ((r?.n ?? 0) >= MAX_ATTEMPTS) throw new AppError(429, `Demasiados intentos. Espera ${WINDOW_MINUTES} minutos y vuelve a probar.`);
}

async function openSession(userId: string): Promise<void> {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + DAYS * 86_400_000);
  const h = await headers();
  await db.delete(t.sessions).where(lt(t.sessions.expiresAt, new Date()));
  await db.insert(t.sessions).values({ id: sha256(token), userId, expiresAt, userAgent: h.get('user-agent')?.slice(0, 300) });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', path: '/', expires: expiresAt,
    secure: env().NODE_ENV === 'production' && h.get('x-forwarded-proto') === 'https',
  });
}

export async function register(input: z.infer<typeof registerSchema>): Promise<string> {
  const passwordHash = await hash(input.password, ARGON);
  const id = await db.transaction(async (tx) => {
    // Cerrojo: dos registros simultáneos no pueden colarse como "primer usuario".
    await tx.execute(sql`select pg_advisory_xact_lock(4711)`);
    if (!env().KIRIKI_ALLOW_SIGNUPS) {
      const [r] = await tx.select({ n: count() }).from(t.users);
      if ((r?.n ?? 0) > 0) throw new AppError(403, 'Esta instalación no admite cuentas nuevas.');
    }
    const [row] = await tx.insert(t.users).values({ name: input.name, email: input.email, timezone: input.timezone, passwordHash })
      .onConflictDoNothing().returning({ id: t.users.id });
    if (!row) throw new AppError(409, 'Revisa los datos.', { email: 'Ya hay una cuenta con este correo.' });
    return row.id;
  });
  await openSession(id);
  return id;
}

let decoy: Promise<string> | null = null;

export async function login(input: z.infer<typeof credentialsSchema>): Promise<void> {
  await throttle(input.email);
  const user = await db.query.users.findFirst({ where: eq(t.users.email, input.email) });
  // Se calcula siempre un hash: el tiempo de respuesta no delata si el correo existe.
  decoy ??= hash('kiriki-decoy', ARGON);
  const ok = await verify(user?.passwordHash ?? (await decoy), input.password);
  if (!user || !ok) {
    await db.insert(t.authAttempts).values({ key: input.email });
    throw new AppError(401, 'El correo o la contraseña no coinciden.');
  }
  await db.delete(t.authAttempts).where(eq(t.authAttempts.key, input.email));
  await openSession(user.id);
}

export async function logout(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(t.sessions).where(eq(t.sessions.id, sha256(token)));
  jar.delete(COOKIE);
}

export async function checkPassword(userId: string, password: string): Promise<void> {
  await throttle(userId);
  const user = await db.query.users.findFirst({ where: eq(t.users.id, userId) });
  if (!user || !(await verify(user.passwordHash, password))) {
    await db.insert(t.authAttempts).values({ key: userId });
    throw new AppError(403, 'La contraseña no es correcta.', { password: 'La contraseña no es correcta.' });
  }
}

export async function changePassword(userId: string, current: string, next: string): Promise<void> {
  await checkPassword(userId, current);
  await db.update(t.users).set({ passwordHash: await hash(next, ARGON) }).where(eq(t.users.id, userId));
  // Cierra las demás sesiones abiertas.
  await db.delete(t.sessions).where(eq(t.sessions.userId, userId));
  await openSession(userId);
}

export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const env = alias(t.users, 'demo_env');
  const { id, email, name, timezone, currency, preferences } = getTableColumns(t.users);
  const [row] = await db.select({ owner: { id, email, name, timezone, currency, preferences }, env: { id: env.id, preferences: env.preferences } }).from(t.sessions).innerJoin(t.users, eq(t.users.id, t.sessions.userId))
    .leftJoin(env, and(eq(env.demoOf, t.users.id), eq(t.sessions.demo, true)))
    .where(and(eq(t.sessions.id, sha256(token)), gt(t.sessions.expiresAt, new Date())));
  if (!row) return null;
  const base = { ...row.owner, ownerId: row.owner.id, demo: false, sessionId: sha256(token) };
  // En la demostración todo se lee y se escribe como el otro propietario; solo la identidad visible es la tuya.
  return row.env?.id && row.env.preferences?.demoReady ? { ...base, id: row.env.id, preferences: row.env.preferences, demo: true } : base;
});

/** Cambia el entorno que ve esta sesión. */
export async function viewDemo(on: boolean): Promise<void> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (token) await db.update(t.sessions).set({ demo: on }).where(eq(t.sessions.id, sha256(token)));
}

/** Para páginas: sin sesión, lleva a la entrada. */
export async function requireUser(): Promise<User> {
  return (await currentUser()) ?? redirect('/entrar');
}
