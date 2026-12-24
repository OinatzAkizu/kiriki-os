/** Utilidades de fecha con zona horaria. Un "día" es siempre un texto YYYY-MM-DD. */
export type Day = string;

const formatters = new Map<string, Intl.DateTimeFormat>();

function partsIn(date: Date, tz: string) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    formatters.set(tz, f);
  }
  const p: Record<string, string> = {};
  for (const { type, value } of f.formatToParts(date)) p[type] = value;
  return p as { year: string; month: string; day: string; hour: string; minute: string; second: string };
}

export function isTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function dayIn(date: Date, tz: string): Day {
  const p = partsIn(date, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

export function timeIn(date: Date, tz: string): string {
  const p = partsIn(date, tz);
  return `${p.hour}:${p.minute}`;
}

/** Valor para un <input type="datetime-local"> en la zona del usuario. */
export function localInput(date: Date, tz: string): string {
  return `${dayIn(date, tz)}T${timeIn(date, tz)}`;
}

/** Interpreta "YYYY-MM-DDTHH:mm" como hora de pared en `tz`. */
export function zonedToDate(local: string, tz: string): Date {
  const wall = Date.parse(`${local.length === 16 ? `${local}:00` : local}Z`);
  if (Number.isNaN(wall)) return new Date(Number.NaN);
  const offsetAt = (at: number) => {
    const p = partsIn(new Date(at), tz);
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`) - Math.floor(at / 1000) * 1000;
  };
  // Dos pasadas bastan para los cambios de hora.
  let at = wall - offsetAt(wall);
  at = wall - offsetAt(at);
  return new Date(at);
}

export const isDay = (s: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) &&
  new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);

const utc = (d: Day) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date): Day => d.toISOString().slice(0, 10);

export function addDays(d: Day, n: number): Day {
  const x = utc(d);
  x.setUTCDate(x.getUTCDate() + n);
  return iso(x);
}
export const diffDays = (a: Day, b: Day): number => Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);
export const monthOf = (d: Day): string => d.slice(0, 7);
export const monthStart = (month: string): Day => `${month}-01`;

export function addMonths(month: string, n: number): string {
  const x = new Date(`${month}-01T00:00:00Z`);
  x.setUTCMonth(x.getUTCMonth() + n);
  return x.toISOString().slice(0, 7);
}
export const monthEnd = (month: string): Day => addDays(monthStart(addMonths(month, 1)), -1);
export const daysInMonth = (month: string): number => Number(monthEnd(month).slice(8));

/** 1 = lunes … 7 = domingo */
export const isoWeekday = (d: Day): number => utc(d).getUTCDay() || 7;
export const weekStart = (d: Day): Day => addDays(d, 1 - isoWeekday(d));

export function dayRange(from: Day, to: Day): Day[] {
  const out: Day[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-ES', { ...options, timeZone: 'UTC' });
const F = {
  short: fmt({ day: 'numeric', month: 'short' }),
  medium: fmt({ day: 'numeric', month: 'short', year: 'numeric' }),
  long: fmt({ weekday: 'long', day: 'numeric', month: 'long' }),
  weekday: fmt({ weekday: 'short', day: 'numeric' }),
  month: fmt({ month: 'long', year: 'numeric' }),
  monthShort: fmt({ month: 'short', year: '2-digit' }),
};

export function formatDay(d: Day, style: 'short' | 'medium' | 'long' | 'weekday' = 'medium'): string {
  return F[style].format(utc(d)).replaceAll('.', '');
}
export const formatMonth = (m: string, style: 'month' | 'monthShort' = 'month'): string =>
  F[style].format(utc(monthStart(m))).replaceAll('.', '');

/** "hoy", "mañana", "ayer", "en 4 días", "hace 3 días" o la fecha. */
export function relativeDay(d: Day, today: Day): string {
  const n = diffDays(today, d);
  if (n === 0) return 'hoy';
  if (n === 1) return 'mañana';
  if (n === -1) return 'ayer';
  if (n > 1 && n < 7) return `en ${n} días`;
  if (n < -1 && n > -7) return `hace ${-n} días`;
  return formatDay(d, n > 300 || n < -300 ? 'medium' : 'short');
}

export function formatDateTime(date: Date, tz: string): string {
  return `${formatDay(dayIn(date, tz), 'short')}, ${timeIn(date, tz)}`;
}

export function relativeTime(date: Date, now: Date, tz: string): string {
  const s = Math.round((now.getTime() - date.getTime()) / 1000);
  if (s >= 0 && s < 60) return 'ahora';
  if (s >= 0 && s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s >= 0 && s < 86_400) return `hace ${Math.floor(s / 3600)} h`;
  return formatDateTime(date, tz);
}
