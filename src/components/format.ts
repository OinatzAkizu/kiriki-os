import type { Cell } from '@/domain/blocks';
import { money, number, percent, rMultiple, type ValueFormat } from '@/domain/format';
import { formatDay, isDay } from '@/domain/time';

export function show(v: Cell | undefined, f: ValueFormat | undefined, currency: string): string {
  if (v === null || v === undefined || v === '') return '–';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return '–';
    if (f === 'money') return money(v, currency);
    if (f === 'moneySigned') return money(v, currency, { signed: true });
    if (f === 'percent') return percent(v);
    if (f === 'r') return rMultiple(v);
    return number(v);
  }
  return f === 'date' && isDay(v) ? formatDay(v) : v;
}
export const isNumeric = (f?: ValueFormat) => f === 'money' || f === 'moneySigned' || f === 'number' || f === 'percent' || f === 'r';
