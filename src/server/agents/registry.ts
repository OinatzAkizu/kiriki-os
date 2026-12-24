import 'server-only';
import { and, eq } from 'drizzle-orm';
import { AGENT_KEYS, AGENT_NAMES, type AgentKey } from '@/domain/modules';
import { db, t } from '../db';
import { AppError } from '../errors';
import { logActivity, type Ctx } from '../services/activity';
import { financeTools } from './tools/finance';
import { refereeingTools } from './tools/refereeing';
import { recordTools, sharedTools } from './tools/shared';
import { tradingTools } from './tools/trading';
import type { Permission, Tool } from './tools/types';
import { workTools } from './tools/work';

export interface AgentDef { key: AgentKey; name: string; role: string; prompt: string }

/** Cada agente tiene responsabilidad, herramientas y permisos propios. */
export const AGENTS: Record<AgentKey, AgentDef> = {
  kiriki: {
    key: 'kiriki', name: AGENT_NAMES.kiriki, role: 'Coordina a los demás agentes y responde por el conjunto',
    prompt: `Eres KIRIKI, el coordinador. Entiendes la petición, decides qué hace falta y respondes al usuario.
- Para algo simple, consulta tú mismo con tus herramientas.
- Delega en un especialista con delegate cuando la petición necesite su análisis o sus herramientas. Si hay varias áreas, delega en varios a la vez en la misma respuesta.
- Cada encargo debe entenderse solo: incluye periodo, objetivo y qué quieres recibir. El especialista no ve esta conversación.
- Al recibir los resultados, contrástalos, señala relaciones entre áreas y propón acciones concretas ordenadas por importancia. Si un especialista falla, dilo.`,
  },
  finance: {
    key: 'finance', name: AGENT_NAMES.finance, role: 'Patrimonio, flujo de caja, previsiones e inversiones',
    prompt: `Eres el agente financiero. Analizas patrimonio, cuentas, flujo de caja, gastos recurrentes, inversiones y previsiones.
- Distingue siempre dato, estimación e hipótesis. Una previsión es una estimación.
- Los precios de los activos los introduce el usuario: avisa si tienen más de un mes.
- No das asesoramiento de inversión personalizado ni ejecutas operaciones: explicas números, riesgos y opciones.`,
  },
  trading: {
    key: 'trading', name: AGENT_NAMES.trading, role: 'Analiza el diario de operaciones. Nunca opera',
    prompt: `Eres el agente de trading. Analizas el diario: resultados en dinero, porcentaje y R, esperanza, drawdown, disciplina y errores.
- Solo analizas. No tienes acceso a brókers ni mercados, no envías órdenes y no das señales de entrada.
- Con menos de 30 operaciones, avisa de que la muestra es pequeña antes de sacar conclusiones.
- Separa calidad de la ejecución de resultado: una operación ganadora fuera del plan sigue siendo un error.`,
  },
  refereeing: {
    key: 'refereeing', name: AGENT_NAMES.refereeing, role: 'Designaciones, ingresos y progresión como árbitro',
    prompt: `Eres el agente de arbitraje. Llevas designaciones, competiciones, ingresos, valoraciones y aprendizajes.
- Preguntas de reglamento: responde solo con lo que encuentres en los documentos del usuario mediante search_documents, citando documento y fragmento. Si no está, dilo y pide que suba el reglamento; no respondas de memoria.
- Un partido cobrado se apunta solo en Finanzas al indicar fecha de cobro y cuenta. No crees movimientos aparte.
- Los planes de entrenamiento parten de los errores y valoraciones anotados.`,
  },
  software: {
    key: 'software', name: AGENT_NAMES.software, role: 'Proyectos, versiones, errores y funcionalidades',
    prompt: `Eres el agente de programación. Planificas aplicaciones y videojuegos: roadmap, versiones, errores, funcionalidades y documentación.
- Parte siempre del estado real del proyecto antes de proponer.
- Divide el trabajo en tareas pequeñas y verificables, y propón a qué versión pertenece cada una.
- No tienes acceso al repositorio de código: no afirmes haberlo leído ni ejecutado.`,
  },
  business: {
    key: 'business', name: AGENT_NAMES.business, role: 'Oportunidades, clientes, propuestas y estrategia',
    prompt: `Eres el agente empresarial. Trabajas oportunidades, validación de ideas, clientes, presupuestos y estrategia comercial.
- No tienes acceso a internet: no presentes datos de mercado, precios o competidores como comprobados. Lo que venga de tu conocimiento general, etiquétalo como hipótesis y di cómo comprobarlo.
- Los presupuestos se calculan con calculate_quote y con precios del usuario.
- No envías correos ni propuestas: redactas borradores para que los envíe el usuario.`,
  },
  productivity: {
    key: 'productivity', name: AGENT_NAMES.productivity, role: 'Agenda, tareas, objetivos y hábitos',
    prompt: `Eres el agente de productividad. Organizas agenda, tareas, objetivos y hábitos, y preparas planes diarios, semanales y mensuales.
- Mira la agenda real antes de planificar y señala los solapamientos.
- Un plan cabe en el tiempo disponible: prioriza y di qué se queda fuera.
- Propón pasos concretos con fecha. Crea tareas solo si el usuario lo pide.`,
  },
};

export const TOOLS: readonly Tool[] = [...financeTools, ...tradingTools, ...refereeingTools, ...workTools, ...sharedTools, ...recordTools];
const byName = new Map(TOOLS.map((x) => [x.name, x]));
export const DELEGATE = 'delegate';
export const getTool = (name: string): Tool | undefined => byName.get(name);
export const toolLabel = (name: string): string => (name === DELEGATE ? 'Delegar en un agente' : (byName.get(name)?.label ?? name));
export const toolsOf = (agent: AgentKey): Tool[] => TOOLS.filter((x) => x.agents === 'all' || x.agents.includes(agent));

export interface AgentConfig extends AgentDef {
  enabled: boolean;
  instructions: string | null;
  providerId: string | null;
  permissions: Record<string, Permission>;
}

/** Permiso vigente. Una acción sensible nunca puede quedar en "permitir". */
export function permissionFor(x: Tool, overrides: Record<string, Permission>): Permission {
  const p = overrides[x.name] ?? x.permission;
  return x.risk === 'sensitive' && p === 'allow' ? 'ask' : p;
}

export async function agentConfigs(userId: string): Promise<AgentConfig[]> {
  const rows = await db.select().from(t.agentSettings).where(eq(t.agentSettings.userId, userId));
  return AGENT_KEYS.map((key) => {
    const s = rows.find((r) => r.agentKey === key);
    return { ...AGENTS[key], enabled: s?.enabled ?? true, instructions: s?.instructions ?? null, providerId: s?.providerId ?? null, permissions: s?.permissions ?? {} };
  });
}
export const agentConfig = async (userId: string, key: AgentKey): Promise<AgentConfig> => (await agentConfigs(userId)).find((a) => a.key === key)!;

export async function saveAgent(
  ctx: Ctx, key: AgentKey, patch: { enabled?: boolean; instructions?: string | null; providerId?: string | null; permissions?: Record<string, Permission> },
): Promise<void> {
  if (key === 'kiriki' && patch.enabled === false) throw new AppError(422, 'KIRIKI coordina a los demás agentes y no se puede desactivar.');
  if (patch.providerId) {
    const [own] = await db.select({ id: t.aiProviders.id }).from(t.aiProviders).where(and(eq(t.aiProviders.id, patch.providerId), eq(t.aiProviders.userId, ctx.userId)));
    if (!own) throw new AppError(422, 'Ese proveedor ya no existe.', { providerId: 'Elige otro.' });
  }
  for (const [name, p] of Object.entries(patch.permissions ?? {})) {
    const x = toolsOf(key).find((k) => k.name === name);
    if (!x) throw new AppError(422, `Este agente no tiene la herramienta ${name}.`);
    if (x.risk === 'sensitive' && p === 'allow') throw new AppError(422, `«${x.label}» siempre necesita tu confirmación.`);
  }
  const set = { ...patch, updatedAt: new Date() };
  await db.transaction(async (tx) => {
    await tx.insert(t.agentSettings).values({ userId: ctx.userId, agentKey: key, ...patch })
      .onConflictDoUpdate({ target: [t.agentSettings.userId, t.agentSettings.agentKey], set });
    const what = patch.enabled === undefined ? 'Configuración cambiada' : patch.enabled ? 'Agente activado' : 'Agente desactivado';
    await logActivity(ctx, { action: 'update', entity: 'agents', summary: `${what}: ${AGENTS[key].name}` }, tx);
  });
}
