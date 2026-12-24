import type { Tone } from '@/domain/blocks';

/** Estados de una ejecución. Sin "use client" para poder usarlo también en el servidor. */
export const RUN_STATUS: Record<string, { label: string; tone: Tone; live?: boolean }> = {
  queued: { label: 'En cola', tone: 'info', live: true }, running: { label: 'Trabajando', tone: 'info', live: true }, waiting: { label: 'Esperando', tone: 'warn' },
  done: { label: 'Terminado', tone: 'pos' }, failed: { label: 'Fallido', tone: 'neg' }, cancelled: { label: 'Cancelado', tone: 'muted' }, rejected: { label: 'Rechazado', tone: 'muted' },
};
export const isActive = (s: string) => ['queued', 'running', 'waiting'].includes(s);
export const TRIGGERS: Record<string, string> = { chat: 'Conversación', automation: 'Automatización', delegation: 'Delegada', direct: 'Consulta directa' };
