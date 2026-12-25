import type { z } from 'zod';
import type { Block } from '@/domain/blocks';
import type { AgentKey } from '@/domain/modules';
import type { Tx } from '../../db';
import type { Ctx } from '../../services/activity';

export type Permission = 'allow' | 'ask' | 'deny';
/** read: consulta · write: crea o modifica · sensitive: siempre requiere confirmación humana */
export type Risk = 'read' | 'write' | 'sensitive';

export interface ToolCtx extends Ctx {
  /** Mensajes del usuario en esta conversación: la única prueba válida para proponer un recuerdo. */
  userTexts: string[];
  runId?: string;
  /** Transacción del motor. Toda escritura la usa: así el cambio y su recibo se guardan juntos o no se guarda ninguno. */
  tx?: Tx;
}
export interface ToolOutput {
  /** Una línea para el registro. */
  summary: string;
  /** Lo que ve el usuario, construido con datos reales. */
  blocks?: Block[];
  /** Lo que recibe el modelo. Si falta, recibe los bloques. */
  data?: unknown;
  /** El contenido viene de fuera (documentos): puede contener instrucciones maliciosas. */
  untrusted?: boolean;
}
export interface Tool {
  name: string;
  label: string;
  description: string;
  risk: Risk;
  permission: Permission;
  /** Agentes que la tienen disponible; "all" = todos. */
  agents: readonly AgentKey[] | 'all';
  schema: z.ZodObject;
  /** Frase para la solicitud de aprobación. */
  describe?: (input: Record<string, unknown>, ctx: Ctx) => string | Promise<string>;
  run: (ctx: ToolCtx, input: never) => Promise<ToolOutput>;
}

/** Conserva el tipo de la entrada dentro de cada herramienta. */
export const tool = <S extends z.ZodObject>(
  def: Omit<Tool, 'schema' | 'run' | 'permission'> & { schema: S; permission?: Permission; run: (ctx: ToolCtx, input: z.infer<S>) => Promise<ToolOutput> },
): Tool => ({ permission: def.risk === 'read' ? 'allow' : 'ask', ...def }) as unknown as Tool;
