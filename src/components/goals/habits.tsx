'use client';
import clsx from 'clsx';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { plural } from '@/domain/format';
import { formatDay } from '@/domain/time';
import { api, useAction } from '../api';
import { EditRow } from '../records/buttons';
import { Sheetlike } from '../ui/display';

interface Habit { id: string; name: string; archived: boolean; weeklyTarget: number; thisWeek: number; streak: number; days: string[]; record: Record<string, unknown> }

export function HabitGrid({ days, habits }: { days: string[]; habits: Habit[] }) {
  const { run } = useAction();
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const toggle = (h: Habit, d: string, done: boolean) => {
    const k = `${h.id}${d}`;
    setLocal((x) => ({ ...x, [k]: done }));
    void run(() => api(`/api/habits/${h.id}/log`, 'PUT', { date: d, done })).finally(() => setLocal(({ [k]: _, ...rest }) => rest));
  };
  return (
    <Sheetlike><div className="overflow-x-auto"><table className="w-full text-sm">
      <thead><tr className="border-b border-line text-xs text-text-2"><th scope="col" className="sticky left-0 min-w-24 bg-panel px-4 md:min-w-40 py-2 text-left font-[510]">Hábito</th>{days.map((d, i) => <th key={d} scope="col" className={clsx('px-0.5 py-2 text-center font-[510]', i < days.length - 5 && 'max-md:hidden', i === days.length - 1 && 'text-text')}>{formatDay(d, 'weekday').replace(',', '')}</th>)}<th scope="col" className="px-4 py-2 text-right font-[510] sm:whitespace-nowrap">Esta semana</th><th scope="col" className="px-4 py-2 text-right font-[510] max-md:hidden">Racha</th></tr></thead>
      <tbody>{habits.map((h) => (
        <tr key={h.id} className={clsx('border-b border-line last:border-0', h.archived && 'text-text-3')}>
          <th scope="row" className="sticky left-0 bg-panel px-4 py-2 text-left font-normal"><EditRow entity="habits" id={h.id} values={h.record} className="hover:underline">{h.name}</EditRow></th>
          {days.map((d, i) => { const on = local[`${h.id}${d}`] ?? h.days.includes(d); return <td key={d} className={clsx('px-0.5 py-1.5 text-center', i < days.length - 5 && 'max-md:hidden')}><button type="button" aria-pressed={on} disabled={h.archived} aria-label={`${h.name}, ${formatDay(d, 'long')}`} onClick={() => toggle(h, d, !on)} className={clsx('inline-grid size-7 place-items-center align-middle rounded-sm border pointer-coarse:size-9', on ? 'border-transparent bg-mark text-bg' : 'border-line hover:border-line-strong')}>{on && <Check size={14} strokeWidth={2.5} aria-hidden />}</button></td>; })}
          <td className={clsx('num pr-4 pl-2 text-right', h.thisWeek >= h.weeklyTarget && 'text-pos')}>{h.thisWeek} de {h.weeklyTarget}</td><td className="num px-4 text-right whitespace-nowrap max-md:hidden">{plural(h.streak, 'semana', 'semanas')}</td>
        </tr>
      ))}</tbody>
    </table></div></Sheetlike>
  );
}
