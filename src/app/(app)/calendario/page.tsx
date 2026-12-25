import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { NewButton } from '@/components/records/buttons';
import { OpenFromUrl } from '@/components/records/table';
import { formValues } from '@/components/records/values';
import { LinkButton } from '@/components/ui/button';
import { Section, Sheetlike } from '@/components/ui/display';
import { Page, param, type Search } from '@/components/ui/page';
import { agendaState, endOf, findConflicts, isCommitment, type AgendaItem } from '@/domain/agenda';
import { plural } from '@/domain/format';
import { addDays, addMonths, dayIn, dayRange, formatDay, formatMonth, isDay, monthEnd, monthOf, monthStart, weekStart } from '@/domain/time';
import { and, eq } from 'drizzle-orm';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { db, t } from '@/server/db';
import { loadAgenda } from '@/server/services/agenda';

export const metadata = { title: 'Calendario' };
const SOURCE: Record<AgendaItem['source'], { label: string; mark: string }> = {
  event: { label: 'Evento', mark: 'bg-info' }, match: { label: 'Partido', mark: 'bg-series-2' }, task: { label: 'Tarea', mark: 'bg-text-3' }, goal: { label: 'Objetivo', mark: 'bg-pos' }, milestone: { label: 'Entrega', mark: 'bg-text-3' }, opportunity: { label: 'Negocio', mark: 'bg-text-3' },
};

export default async function Calendar({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const ctx = ctxOf(user);
  const now = new Date();
  const today = dayIn(now, ctx.tz);
  const [asked, opening] = [await param(searchParams, 'dia'), await param(searchParams, 'abrir')];
  const target = opening && /^[0-9a-f-]{36}$/.test(opening) ? await db.query.events.findFirst({ where: and(eq(t.events.id, opening), eq(t.events.userId, user.id)) }) : undefined;
  const day = asked && isDay(asked) ? asked : target ? dayIn(target.startsAt, ctx.tz) : today;
  const month = monthOf(day);
  const [from, to] = [weekStart(monthStart(month)), addDays(weekStart(monthEnd(month)), 6)];
  const items = await loadAgenda(ctx, from, to);
  const conflicts = findConflicts(items);
  const clash = new Set(conflicts.flatMap((c) => [c.a.id, c.b.id]));
  const events = await db.select().from(t.events).where(eq(t.events.userId, user.id));
  const of = (d: string) => items.filter((i) => i.day === d);
  const chosen = of(day);
  const state = (i: AgendaItem) => (isCommitment(i) && !i.done ? { past: 'Terminado', ongoing: 'En curso', upcoming: null }[agendaState(i, now, today)] : null);
  const note = (i: AgendaItem) => [state(i), i.endsAt && dayIn(new Date(endOf(i)), ctx.tz) > i.day && `hasta el ${formatDay(dayIn(new Date(endOf(i)), ctx.tz), 'short')}`, clash.has(i.id) ? 'se solapa con otro' : (i.detail ?? SOURCE[i.source].label)].filter(Boolean).join(', ');
  const link = (d: string) => `/calendario?dia=${d}`;
  return (
    <Page title="Calendario" actions={<><LinkButton href="/calendario">Hoy</LinkButton><NewButton entity="events" defaults={{ startsAt: `${day}T10:00` }} /></>}>
      <OpenFromUrl entity="events" rows={events.map((e) => ({ id: e.id, record: formValues('events', e, ctx.tz) }))} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Sheetlike>
          <header className="flex h-11 items-center gap-1 border-b border-line px-3"><h2 className="flex-1 pl-1 text-sm first-letter:uppercase">{formatMonth(month)}</h2><LinkButton size="sm" variant="ghost" href={link(monthStart(addMonths(month, -1)))} icon={<ChevronLeft size={16} aria-hidden />}><span className="sr-only">Mes anterior</span></LinkButton><LinkButton size="sm" variant="ghost" href={link(monthStart(addMonths(month, 1)))} icon={<ChevronRight size={16} aria-hidden />}><span className="sr-only">Mes siguiente</span></LinkButton></header>
          <div className="grid grid-cols-7 border-b border-line text-xs text-text-3">{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => <div key={d} className="px-2 py-1.5">{d}</div>)}</div>
          <div className="hairline-grid grid-cols-7">
            {dayRange(from, to).map((d) => { const list = of(d); const out = monthOf(d) !== month; return (
              <div key={d} className={`relative min-h-14 p-1 md:min-h-[104px] ${d === day ? '!bg-raised' : ''}`}>
                <Link href={link(d)} scroll={false} aria-current={d === day ? 'date' : undefined} aria-label={`${formatDay(d, 'long')}, ${plural(list.length, 'compromiso', 'compromisos')}`} className="absolute inset-0" />
                <span className={`num grid size-6 place-items-center rounded-full text-xs ${d === today ? 'bg-mark font-[620] text-bg' : out ? 'text-text-3' : ''}`}>{Number(d.slice(8))}</span>
                <ul className="mt-1 hidden space-y-0.5 md:block">{list.slice(0, 3).map((i) => <li key={`${i.source}${i.id}`} className={`flex items-center gap-1.5 truncate px-1 text-2xs ${i.done || out ? 'text-text-3' : 'text-text-2'}`}><span aria-hidden className={`size-1.5 shrink-0 rounded-[2px] ${clash.has(i.id) ? 'bg-neg' : SOURCE[i.source].mark}`} /><span className={`truncate ${i.done ? 'line-through' : ''}`}>{i.time && <span className="num">{i.time} </span>}{i.title}</span></li>)}{list.length > 3 && <li className="px-1 text-2xs text-text-3">{list.length - 3} más</li>}</ul>
                <div className="mt-1 flex flex-wrap gap-0.5 px-1 md:hidden" aria-hidden>{list.slice(0, 4).map((i) => <span key={`${i.source}${i.id}`} className={`size-1.5 rounded-[2px] ${clash.has(i.id) ? 'bg-neg' : SOURCE[i.source].mark}`} />)}</div>
              </div>
            ); })}
          </div>
          <footer className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-4 py-2 text-xs text-text-2">{([['bg-info', 'Evento'], ['bg-series-2', 'Partido'], ['bg-pos', 'Objetivo'], ['bg-text-3', 'Tarea, entrega o negocio'], ['bg-neg', 'Se solapa']] as const).map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span aria-hidden className={`size-1.5 rounded-[2px] ${c}`} />{l}</span>)}</footer>
        </Sheetlike>
        <Sheetlike className="hairline-grid">
          <Section title={<span className="inline-block first-letter:uppercase">{formatDay(day, 'long')}</span>} action={<NewButton entity="tasks" variant="ghost" size="sm" defaults={{ dueDate: day }}>Tarea</NewButton>}>
            {chosen.length ? <ul className="divide-y divide-line">{chosen.map((i) => <li key={`${i.source}${i.id}`}><Link href={i.href} className="flex gap-3 py-2 hover:text-mark"><span className="num w-10 shrink-0 font-mono text-xs text-text-2">{i.time ?? 'día'}</span><span className="min-w-0"><span className={`block text-sm ${i.done ? 'text-text-3 line-through' : state(i) === 'Terminado' ? 'text-text-3' : ''}`}>{i.title}</span><span className={`text-xs ${clash.has(i.id) ? 'text-neg' : 'text-text-3'}`}>{state(i) === 'En curso' && <span aria-hidden className="mr-1.5 inline-block size-1.5 rounded-full bg-mark align-middle" />}{note(i)}</span></span></Link></li>)}</ul> : <p className="py-1 text-sm text-text-2">Día libre.</p>}
          </Section>
          {conflicts.length > 0 && <Section title="Solapamientos"><ul className="divide-y divide-line">{conflicts.map((c, n) => <li key={n}><Link href={link(c.a.day)} className="block py-2 text-sm hover:text-mark">{c.a.title} y {c.b.title}<span className="block text-xs text-text-2">{formatDay(c.a.day, 'short')}, {c.a.time} y {c.b.time}</span></Link></li>)}</ul></Section>}
        </Sheetlike>
      </div>
    </Page>
  );
}
