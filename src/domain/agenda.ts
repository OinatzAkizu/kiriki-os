import type { Day } from './time';

export interface AgendaItem {
  id: string;
  source: 'event' | 'match' | 'task' | 'goal' | 'milestone' | 'opportunity';
  title: string;
  detail?: string;
  day: Day;
  /** HH:mm en la zona del usuario; ausente = todo el día. */
  time?: string;
  startsAt?: Date;
  endsAt?: Date;
  href: string;
  done?: boolean;
  /** Empezó antes del primer día que se muestra y sigue en marcha. */
  continues?: boolean;
}

export interface Conflict { a: AgendaItem; b: AgendaItem }

const HOUR = 3_600_000;
/** Sin hora de fin se asume una hora (dos en un partido). */
export const endOf = (i: AgendaItem): number =>
  i.endsAt?.getTime() ?? (i.startsAt!.getTime() + (i.source === 'match' ? 2 : 1) * HOUR);

export function findConflicts(items: readonly AgendaItem[]): Conflict[] {
  const timed = items.filter((i) => i.startsAt && !i.done).sort((a, b) => a.startsAt!.getTime() - b.startsAt!.getTime());
  const out: Conflict[] = [];
  for (let i = 0; i < timed.length; i += 1) {
    for (let j = i + 1; j < timed.length; j += 1) {
      const a = timed[i]!;
      const b = timed[j]!;
      if (b.startsAt!.getTime() >= endOf(a)) continue;
      out.push({ a, b });
    }
  }
  return out;
}

export type AgendaState = 'past' | 'ongoing' | 'upcoming';
/** Un compromiso con hora se compara con el reloj; uno de día completo, con el calendario. */
export function agendaState(i: AgendaItem, now: Date, today: Day): AgendaState {
  if (i.startsAt) return endOf(i) <= now.getTime() ? 'past' : i.startsAt.getTime() <= now.getTime() ? 'ongoing' : 'upcoming';
  return i.day < today ? 'past' : i.day === today ? 'ongoing' : 'upcoming';
}
/** Compromisos con otros o con hora. Una tarea o un plazo son trabajo tuyo, no una cita. */
export const isCommitment = (i: AgendaItem): boolean => i.source === 'event' || i.source === 'match';

export const sortAgenda = (items: AgendaItem[]): AgendaItem[] =>
  items.sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title));
