import 'server-only';
import { ENTITIES, isEntityKey } from '@/domain/entities';
import { agentName } from '@/domain/modules';
import type { t } from '../db';

const VERBS: Record<string, string> = {
  create: 'Creado', update: 'Cambiado', delete: 'Eliminado', complete: 'Completado', propose: 'Propuesto', confirm: 'Confirmado', approve: 'Aprobado', reject: 'Rechazado', cancel: 'Cancelado', run: 'Ejecutado', login: 'Sesión iniciada', upload: 'Subido', fail: 'Fallo',
};
const THINGS: Record<string, string> = { settings: 'ajustes', agents: 'agente', documents: 'documento', reports: 'informe', conversations: 'conversación', demo: 'demostración', provider: 'proveedor de IA', approvals: 'acción', runs: 'ejecución', users: 'cuenta' };

export const entityName = (e: string): string => (isEntityKey(e) ? ENTITIES[e].one : (THINGS[e] ?? e));
export const verb = (a: string): string => VERBS[a] ?? a;
export const actorName = (a: { actor: string; agentKey: string | null }): string => (a.actor === 'agent' ? agentName(a.agentKey) : a.actor === 'system' ? 'Sistema' : 'Tú');
export const activityText = (a: typeof t.activity.$inferSelect): string => `${verb(a.action)}: ${a.summary}`;
