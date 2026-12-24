import type { ValueFormat } from './format';

export type Tone = 'pos' | 'neg' | 'info' | 'warn' | 'muted';
export type Cell = string | number | boolean | null;

/**
 * Resultado estructurado que una herramienta entrega a la interfaz.
 * Lo construye el código a partir de la base de datos, nunca el modelo.
 */
export type Block =
  | { type: 'metrics'; title: string; href?: string; items: { label: string; value: Cell; format?: ValueFormat; tone?: Tone; note?: string }[] }
  | { type: 'table'; title: string; href?: string; columns: { key: string; label: string; format?: ValueFormat }[]; rows: Record<string, Cell>[]; more?: number }
  | { type: 'line'; title: string; href?: string; format: ValueFormat; points: { x: string; y: number }[] }
  | { type: 'bars'; title: string; href?: string; format: ValueFormat; bars: { label: string; value: number }[] }
  | { type: 'list'; title: string; href?: string; items: { text: string; detail?: string; tone?: Tone; href?: string }[] }
  | { type: 'record'; title: string; href?: string; fields: { label: string; value: string }[] };
