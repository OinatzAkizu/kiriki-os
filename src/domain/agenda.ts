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

export const sortAgenda = (items: AgendaItem[]): AgendaItem[] =>
  items.sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title));
