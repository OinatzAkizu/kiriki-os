import 'server-only';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { preferencesSchema } from '@/domain/preferences';
import type { Schedule } from '@/domain/schedule';
import { isTimezone } from '@/domain/time';
import { checkPassword, type User } from '../auth';
import { db, t } from '../db';
import { logActivity, type Ctx } from './activity';
import { nextRun } from './records';

export const settingsSchema = z.strictObject({
  name: z.string().trim().min(1, 'Escribe tu nombre.').max(80).optional(),
  timezone: z.string().refine(isTimezone, 'Esa zona horaria no existe.').optional(),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Usa un código de tres letras, como EUR.').optional(),
  preferences: preferencesSchema.optional(),
});

export async function saveSettings(ctx: Ctx, user: User, input: z.infer<typeof settingsSchema>): Promise<void> {
  const { preferences, ...rest } = input;
  await db.update(t.users).set({ ...rest, ...(preferences ? { preferences: { ...user.preferences, ...preferences } } : {}) }).where(eq(t.users.id, ctx.userId));
  // Las automatizaciones siguen la hora local del usuario.
  if (input.timezone && input.timezone !== user.timezone) {
    const rows = await db.select().from(t.automations).where(eq(t.automations.userId, ctx.userId));
    for (const a of rows) if (a.enabled) await db.update(t.automations).set({ nextRunAt: nextRun(a as Schedule, input.timezone) }).where(eq(t.automations.id, a.id));
  }
  if (Object.keys(rest).length) await logActivity(ctx, { action: 'update', entity: 'settings', summary: 'Ajustes de la cuenta' });
}

const EXPORTED = {
  cuentas: t.accounts, movimientos: t.transactions, fijos: t.recurring, activos: t.holdings, valoraciones: t.holdingValuations, operaciones: t.trades, capitalTrading: t.capitalMovements, reglasRiesgo: t.riskRules, referencias: t.benchmarks,
  partidos: t.matches, proyectos: t.projects, versiones: t.milestones, tareas: t.tasks, oportunidades: t.opportunities, eventos: t.events, objetivos: t.goals, habitos: t.habits,
  registroHabitos: t.habitLogs, documentos: t.documents, textoDocumentos: t.documentChunks, memoria: t.memories, agentes: t.agentSettings, conversaciones: t.conversations, mensajes: t.messages,
  ejecuciones: t.runs, pasos: t.runSteps, aprobaciones: t.approvals, automatizaciones: t.automations, informes: t.reports, avisosDescartados: t.alertDismissals, actividad: t.activity,
};

/** Todo lo del usuario salvo la contraseña, las sesiones y las claves de IA. */
export async function exportData({ demo: _d, ownerId: _o, sessionId: _x, ...user }: User): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = { formato: 'kiriki-os', version: 2, exportado: new Date().toISOString(), usuario: user };
  for (const [name, table] of Object.entries(EXPORTED)) {
    const rows = (await db.select().from(table as typeof t.accounts).where(eq((table as typeof t.accounts).userId, user.id))) as unknown as Record<string, unknown>[];
    out[name] = rows.map(({ userId: _u, state: _s, ...r }) => r);
  }
  const providers = await db.select().from(t.aiProviders).where(eq(t.aiProviders.userId, user.id));
  out.proveedoresIA = providers.map(({ encryptedKey: _k, userId: _u, ...r }) => r);
  return out;
}

export async function deleteAccount(userId: string, password: string): Promise<void> {
  await checkPassword(userId, password);
  await db.delete(t.users).where(eq(t.users.id, userId));
}
