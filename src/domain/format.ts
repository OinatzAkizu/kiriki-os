export type ValueFormat =
  | 'money' | 'moneySigned' | 'number' | 'percent' | 'r' | 'date' | 'datetime' | 'text' | 'status';

const cache = new Map<string, Intl.NumberFormat>();
function nf(key: string, options: Intl.NumberFormatOptions) {
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat('es-ES', { useGrouping: 'always', ...options } as Intl.NumberFormatOptions);
    cache.set(key, f);
  }
  return f;
}
const minus = (s: string) => s.replace('-', '−');

export function money(v: number, currency = 'EUR', opts: { signed?: boolean; decimals?: 0 | 2 } = {}): string {
  const d = opts.decimals ?? 2;
  return minus(nf(`m${currency}${d}${opts.signed}`, {
    style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d,
    signDisplay: opts.signed ? 'exceptZero' : 'auto',
  }).format(v));
}
export const compactMoney = (v: number, currency = 'EUR'): string =>
  minus(nf(`c${currency}`, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(v));
export const number = (v: number, max = 2): string => minus(nf(`n${max}`, { maximumFractionDigits: max }).format(v));
export const percent = (v: number, max = 1): string =>
  minus(nf(`p${max}`, { style: 'percent', maximumFractionDigits: max }).format(v));
export const rMultiple = (v: number): string =>
  `${minus(nf('r', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' }).format(v))} R`;

export const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
export const plural = (n: number, one: string, many: string): string => `${number(n, 0)} ${n === 1 ? one : many}`;
export const sum = (xs: readonly number[]): number => round2(xs.reduce((a, b) => a + b, 0));

/** Texto sin tildes y en minúsculas, para comparar y buscar. */
export const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
