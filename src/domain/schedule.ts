export const FREQUENCIES = { daily: 'Cada día', weekly: 'Cada semana', monthly: 'Cada mes' } as const;
export const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] as const;

export interface Schedule { frequency: string; weekday: number | null; monthDay: number | null; time: string }

/** Convierte la programación en una expresión cron de 5 campos. */
export function toCron(s: Schedule): string {
  const [h, m] = s.time.split(':').map(Number);
  if (s.frequency === 'weekly') return `${m} ${h} * * ${(s.weekday ?? 1) % 7}`;
  if (s.frequency === 'monthly') return (s.monthDay ?? 1) >= 29 ? `${m} ${h} L * *` : `${m} ${h} ${s.monthDay ?? 1} * *`;
  return `${m} ${h} * * *`;
}

export function describeSchedule(s: Schedule): string {
  if (s.frequency === 'weekly') return `Cada ${WEEKDAYS[(s.weekday ?? 1) - 1]} a las ${s.time}`;
  if (s.frequency === 'monthly') return (s.monthDay ?? 1) >= 29 ? `El último día de cada mes a las ${s.time}` : `El día ${s.monthDay ?? 1} de cada mes a las ${s.time}`;
  return `Cada día a las ${s.time}`;
}

export const REPORT_TYPES = {
  daily: 'Briefing diario',
  weekly: 'Resumen semanal',
  finance: 'Informe financiero mensual',
  trading: 'Rendimiento de trading',
  goals: 'Evaluación de objetivos',
  projects: 'Estado de los proyectos',
} as const;
export type ReportType = keyof typeof REPORT_TYPES;
