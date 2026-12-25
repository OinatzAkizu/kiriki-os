import type { AgendaItem } from './agenda';
import type { Tone } from './blocks';
import { diffDays, formatDay, relativeDay, type Day } from './time';

export interface PriorityTask { id: string; title: string; dueDate: Day | null; priority: string; status: string; project: string | null }
export interface Priority { key: string; title: string; /** Por qué está aquí: siempre un dato, nunca una opinión. */ reason: string; tone?: Tone; href: string; taskId?: string; context?: string }

const RANK: Record<string, number> = { high: 0, normal: 1, low: 2 };

/**
 * Lo que pesa hoy, en este orden: vencido, para hoy, plazos de hoy en otras áreas, en marcha o importante y, por último, lo que vence pronto.
 * Una tarea sin plazo ni prioridad no entra: que exista no la hace urgente.
 */
export function dayPriorities(tasks: readonly PriorityTask[], agenda: readonly AgendaItem[], today: Day): Priority[] {
  const out: (Priority & { weight: number })[] = [];
  for (const k of tasks) {
    if (k.status === 'done') continue;
    const left = k.dueDate ? diffDays(today, k.dueDate) : null;
    const high = k.priority === 'high';
    const why: [number, string, Tone?] | null = left !== null && left < 0 ? [0, `Vencida ${left > -7 ? relativeDay(k.dueDate!, today) : `el ${formatDay(k.dueDate!, 'short')}`}`, 'neg']
      : left === 0 ? [1, 'Vence hoy', 'warn']
        : high ? [3, `Prioridad alta${left !== null ? `, vence ${relativeDay(k.dueDate!, today)}` : ''}`]
          : k.status === 'doing' ? [4, `En marcha${left !== null ? `, vence ${relativeDay(k.dueDate!, today)}` : ''}`]
            : left !== null && left <= 3 ? [5, `Vence ${relativeDay(k.dueDate!, today)}`] : null;
    if (why) out.push({ key: `task-${k.id}`, taskId: k.id, title: k.title, reason: why[1], tone: why[2], context: k.project ?? undefined, href: `/proyectos?vista=tareas&abrir=${k.id}`, weight: why[0] * 10 + (RANK[k.priority] ?? 1) });
  }
  const label: Partial<Record<AgendaItem['source'], string>> = { goal: 'Plazo de un objetivo, hoy', milestone: 'Entrega prevista para hoy', opportunity: 'Paso previsto para hoy' };
  for (const i of agenda) if (i.day === today && !i.done && label[i.source]) out.push({ key: `${i.source}-${i.id}`, title: i.title, reason: label[i.source]!, tone: 'warn', href: i.href, context: i.detail, weight: 20 });
  return out.sort((a, b) => a.weight - b.weight || a.title.localeCompare(b.title, 'es')).map(({ weight: _w, ...p }) => p);
}
