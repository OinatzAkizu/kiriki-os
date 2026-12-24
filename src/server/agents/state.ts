import type { ModelMessage, ToolCall, ToolResult, ToolSpec } from '../ai/types';

/** Llamada a herramienta en curso. Sin `result`, la ejecución no puede continuar. */
export interface PendingCall {
  call: ToolCall;
  stepId?: string;
  /** Momento de la petición, para mostrar los pasos en su orden */
  at?: number;
  approvalId?: string;
  childRunId?: string;
  result?: ToolResult;
}

/**
 * Estado completo de una ejecución. Se guarda en la base de datos en cada paso,
 * así puede detenerse días a la espera de una aprobación y continuar en otro proceso.
 */
export interface RunState {
  system: string;
  /** Congeladas al empezar: el historial solo crece, nunca se reescribe. */
  tools: ToolSpec[];
  messages: ModelMessage[];
  pending: PendingCall[];
  /** Ha leído contenido externo: desde ahí, toda escritura necesita aprobación. */
  tainted: boolean;
  turns: number;
}
