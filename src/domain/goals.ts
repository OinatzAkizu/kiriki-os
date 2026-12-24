import { diffDays, type Day } from './time';

export interface GoalProgress {
  current: number;
  /** 0–1, sin pasar de 1 */
  ratio: number;
  /** Fracción del plazo consumida; null sin fecha límite. */
  elapsed: number | null;
  pace: 'done' | 'ahead' | 'onTrack' | 'behind' | 'overdue' | 'noDeadline';
}

export function progressOf(g: { startValue: number; target: number; startDate: Day; dueDate: Day | null }, current: number, today: Day): GoalProgress {
  const span = g.target - g.startValue;
  const raw = span === 0 ? (current >= g.target ? 1 : 0) : (current - g.startValue) / span;
  const ratio = Math.min(1, Math.max(0, raw));
  if (raw >= 1) return { current, ratio: 1, elapsed: null, pace: 'done' };
  if (!g.dueDate) return { current, ratio, elapsed: null, pace: 'noDeadline' };
  const total = Math.max(1, diffDays(g.startDate, g.dueDate));
  const elapsed = Math.min(1, Math.max(0, diffDays(g.startDate, today) / total));
  if (today > g.dueDate) return { current, ratio, elapsed: 1, pace: 'overdue' };
  const gap = ratio - elapsed;
  return { current, ratio, elapsed, pace: gap > 0.1 ? 'ahead' : gap < -0.1 ? 'behind' : 'onTrack' };
}

export const PACE_LABEL: Record<GoalProgress['pace'], string> = {
  done: 'Conseguido', ahead: 'Por delante', onTrack: 'En ritmo', behind: 'Por detrás', overdue: 'Fuera de plazo', noDeadline: 'Sin fecha',
};
