import 'server-only';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { decrypt, encrypt } from '../crypto';
import { db, t } from '../db';
import { env } from '../env';
import { AppError, notFound } from '../errors';
import { logActivity, type Ctx } from '../services/activity';
import { AnthropicProvider } from './anthropic';
import { OpenAiCompatibleProvider } from './openai-compatible';
import { AiError, type AiProvider, type ProviderConfig } from './types';

/** Añadir un proveedor nuevo es implementar AiProvider y registrarlo aquí. */
const ADAPTERS: Record<string, new (cfg: ProviderConfig) => AiProvider> = {
  anthropic: AnthropicProvider,
  openai_compatible: OpenAiCompatibleProvider,
};

export const providerSchema = z.object({
  kind: z.enum(['anthropic', 'openai_compatible']),
  label: z.string().trim().min(1, 'Ponle un nombre.').max(60),
  baseUrl: z.string().trim().max(300).refine((s) => /^https?:\/\/[^\s@]+$/.test(s) && URL.canParse(s), 'La dirección no es válida.').nullable().optional(),
  model: z.string().trim().min(1, 'Elige un modelo.').max(120),
  effort: z.enum(['low', 'medium', 'high']).nullable().optional(),
  apiKey: z.string().trim().max(500).nullable().optional(),
  isDefault: z.boolean().optional(),
});
export type ProviderInput = z.infer<typeof providerSchema>;

const PRIVATE_V4 = [/^0\./, /^10\./, /^127\./, /^169\.254\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];
export function isPrivateAddress(ip: string): boolean {
  const v4 = ip.toLowerCase().replace(/^::ffff:/, '');
  if (isIP(v4) === 4) return PRIVATE_V4.some((r) => r.test(v4));
  return v4 === '::1' || v4 === '::' || /^f[cd]/.test(v4) || /^fe[89ab]/.test(v4);
}

/** Impide que una cuenta use el servidor para alcanzar servicios internos (SSRF). */
export async function assertReachable(baseUrl: string | null | undefined): Promise<void> {
  if (!baseUrl) return;
  const { KIRIKI_ALLOW_PRIVATE_AI_HOSTS: explicit, KIRIKI_ALLOW_SIGNUPS: multi } = env();
  if (explicit ? explicit === 'true' : !multi) return;
  const host = new URL(baseUrl).hostname.replace(/^\[|\]$/g, '');
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (ips.some(isPrivateAddress)) {
    throw new AppError(422, 'Esta instalación no permite direcciones de red privadas.', { baseUrl: 'Dirección privada. El administrador puede permitirla con KIRIKI_ALLOW_PRIVATE_AI_HOSTS=true.' });
  }
}

type ProviderRow = typeof t.aiProviders.$inferSelect;
const aad = (userId: string) => `ai:${userId}`;

function build(row: Pick<ProviderRow, 'kind' | 'model' | 'baseUrl' | 'effort' | 'encryptedKey' | 'userId'>): AiProvider {
  const Adapter = ADAPTERS[row.kind];
  if (!Adapter) throw new AiError('Este tipo de proveedor de IA no está disponible.');
  return new Adapter({ ...row, apiKey: row.encryptedKey ? decrypt(row.encryptedKey, aad(row.userId)) : null });
}

/** Lo que la interfaz puede ver: nunca la clave, ni cifrada. */
export async function listProviders(userId: string) {
  const rows = await db.select().from(t.aiProviders).where(eq(t.aiProviders.userId, userId)).orderBy(desc(t.aiProviders.isDefault), t.aiProviders.createdAt);
  return rows.map(({ encryptedKey, userId: _u, ...r }) => ({ ...r, hasKey: encryptedKey !== null }));
}
export type ProviderView = Awaited<ReturnType<typeof listProviders>>[number];

export async function resolveProvider(userId: string, providerId?: string | null): Promise<{ provider: AiProvider; row: ProviderRow } | null> {
  const rows = await db.select().from(t.aiProviders).where(eq(t.aiProviders.userId, userId)).orderBy(desc(t.aiProviders.isDefault), t.aiProviders.createdAt);
  const row = rows.find((r) => r.id === providerId) ?? rows[0];
  if (!row) return null;
  await assertReachable(row.baseUrl);
  return { provider: build(row), row };
}

async function getProvider(userId: string, id: string): Promise<ProviderRow> {
  const row = await db.query.aiProviders.findFirst({ where: and(eq(t.aiProviders.id, id), eq(t.aiProviders.userId, userId)) });
  if (!row) throw notFound('Ese proveedor');
  return row;
}

export async function saveProvider(ctx: Ctx, input: ProviderInput, id?: string): Promise<string> {
  const current = id ? await getProvider(ctx.userId, id) : null;
  if (input.kind === 'openai_compatible' && !input.baseUrl) throw new AppError(422, 'Falta la dirección.', { baseUrl: 'Indica la dirección del servicio.' });
  await assertReachable(input.baseUrl);
  // Cambiar la dirección obliga a repetir la clave: así no se puede enviar a otro servidor.
  const moved = current && (current.kind !== input.kind || (current.baseUrl ?? null) !== (input.baseUrl ?? null));
  if (moved && current.encryptedKey && !input.apiKey) throw new AppError(422, 'Vuelve a escribir la clave.', { apiKey: 'Has cambiado el servicio: vuelve a escribir la clave.' });
  if (input.kind === 'anthropic' && !input.apiKey && !current?.encryptedKey) throw new AppError(422, 'Falta la clave.', { apiKey: 'Anthropic necesita una clave de API.' });

  const { apiKey, isDefault, ...fields } = input;
  const values = {
    ...fields, baseUrl: input.baseUrl ?? null, effort: input.effort ?? null, checkedAt: null, checkError: null,
    ...(apiKey ? { encryptedKey: encrypt(apiKey, aad(ctx.userId)), keyHint: apiKey.length > 12 ? `…${apiKey.slice(-4)}` : '…' } : {}),
  };
  return db.transaction(async (tx) => {
    const others = await tx.select({ id: t.aiProviders.id }).from(t.aiProviders).where(eq(t.aiProviders.userId, ctx.userId));
    const makeDefault = isDefault || others.filter((o) => o.id !== id).length === 0;
    if (makeDefault) await tx.update(t.aiProviders).set({ isDefault: false }).where(eq(t.aiProviders.userId, ctx.userId));
    const set = { ...values, ...(makeDefault ? { isDefault: true } : {}) };
    const [row] = id
      ? await tx.update(t.aiProviders).set(set).where(and(eq(t.aiProviders.id, id), eq(t.aiProviders.userId, ctx.userId))).returning({ id: t.aiProviders.id })
      : await tx.insert(t.aiProviders).values({ ...set, userId: ctx.userId }).returning({ id: t.aiProviders.id });
    await logActivity(ctx, { action: id ? 'update' : 'create', entity: 'provider', entityId: row!.id, summary: `Proveedor de IA ${input.label}` }, tx);
    return row!.id;
  });
}

export async function deleteProvider(ctx: Ctx, id: string): Promise<void> {
  const row = await getProvider(ctx.userId, id);
  await db.transaction(async (tx) => {
    await tx.delete(t.aiProviders).where(eq(t.aiProviders.id, id));
    if (row.isDefault) {
      const [next] = await tx.select({ id: t.aiProviders.id }).from(t.aiProviders).where(eq(t.aiProviders.userId, ctx.userId)).orderBy(t.aiProviders.createdAt).limit(1);
      if (next) await tx.update(t.aiProviders).set({ isDefault: true }).where(eq(t.aiProviders.id, next.id));
    }
    await logActivity(ctx, { action: 'delete', entity: 'provider', summary: `Proveedor de IA ${row.label}` }, tx);
  });
}

/** Prueba real: pide al modelo una respuesta mínima. */
export async function checkProvider(userId: string, id: string): Promise<{ ok: boolean; error: string | null }> {
  const row = await getProvider(userId, id);
  let error: string | null = null;
  try {
    await assertReachable(row.baseUrl);
    await build(row).generate({
      system: 'Responde solo con la palabra: listo.', messages: [{ role: 'user', content: '¿Funcionas?' }], tools: [],
      signal: AbortSignal.timeout(60_000), onText: () => {},
    });
  } catch (e) {
    error = e instanceof AiError || e instanceof AppError ? e.message : 'El proveedor no ha respondido a tiempo.';
  }
  await db.update(t.aiProviders).set({ checkedAt: new Date(), checkError: error }).where(eq(t.aiProviders.id, id));
  return { ok: !error, error };
}

export async function discoverModels(userId: string, input: { kind: string; baseUrl?: string | null; apiKey?: string | null; providerId?: string }) {
  await assertReachable(input.baseUrl);
  let encryptedKey = input.apiKey ? encrypt(input.apiKey, aad(userId)) : null;
  if (!encryptedKey && input.providerId) {
    const row = await getProvider(userId, input.providerId);
    // La clave guardada solo se usa contra el servicio para el que se guardó.
    if (row.kind === input.kind && (row.baseUrl ?? null) === (input.baseUrl || null)) encryptedKey = row.encryptedKey;
  }
  try {
    return await build({ kind: input.kind, model: '', baseUrl: input.baseUrl || null, effort: null, encryptedKey, userId }).listModels();
  } catch (e) {
    if (e instanceof AiError) throw new AppError(502, e.message);
    throw e;
  }
}
