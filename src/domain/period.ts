import { addDays, addMonths, diffDays, formatDay, formatMonth, monthEnd, monthOf, monthStart, type Day } from './time';

/** Periodos comunes a todos los módulos. La clave viaja en la URL y se recuerda entre pantallas. */
export const PERIODS = {
  mes: 'Este mes', 'mes-anterior': 'Mes anterior', '30d': 'Últimos 30 días', '90d': 'Últimos 90 días', ano: 'Este año', '12m': 'Últimos 12 meses', todo: 'Todo',
} as const;
export type PeriodKey = keyof typeof PERIODS;
export const isPeriod = (k: string | undefined): k is PeriodKey => k !== undefined && k in PERIODS;
export const PERIOD_COOKIE = 'kiriki_periodo';

export interface Period { key: PeriodKey; label: string; /** null: desde el primer dato */ from: Day | null; to: Day; /** Texto para notas: «del 1 al 25 dic» */ text: string }

export function periodOf(key: PeriodKey, today: Day): Period {
  const month = monthOf(today);
  const prev = addMonths(month, -1);
  const [from, to]: [Day | null, Day] = {
    mes: [monthStart(month), today] as [Day, Day],
    'mes-anterior': [monthStart(prev), monthEnd(prev)] as [Day, Day],
    '30d': [addDays(today, -29), today] as [Day, Day],
    '90d': [addDays(today, -89), today] as [Day, Day],
    ano: [`${today.slice(0, 4)}-01-01`, today] as [Day, Day],
    '12m': [monthStart(addMonths(month, -11)), today] as [Day, Day],
    todo: [null, today] as [null, Day],
  }[key];
  const text = key === 'todo' ? 'desde el primer dato' : key === 'mes-anterior' ? formatMonth(prev) : `del ${formatDay(from!, 'short')} al ${formatDay(to, 'short')}`;
  return { key, label: PERIODS[key], from, to, text };
}
export const inPeriod = (d: Day, p: Pick<Period, 'from' | 'to'>): boolean => (p.from === null || d >= p.from) && d <= p.to;

/** Meses que toca el periodo, sin saltos. `first` es el primer día con datos y acota «todo». */
export function monthsOf(p: Period, first: Day | null): string[] {
  const start = p.from ?? first ?? p.to;
  const out: string[] = [];
  for (let m = monthOf(start); m <= monthOf(p.to); m = addMonths(m, 1)) out.push(m);
  return out;
}
/** Con periodos cortos una columna por mes no dice nada: se agrupa por semanas. */
export const grainOf = (p: Period, first: Day | null): 'week' | 'month' => (diffDays(p.from ?? first ?? p.to, p.to) > 100 ? 'month' : 'week');
