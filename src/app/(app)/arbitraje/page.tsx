import { MapPin } from 'lucide-react';
import Link from 'next/link';
import { ColumnChart, LineChart } from '@/components/charts/charts';
import { NewButton } from '@/components/records/buttons';
import { DataTable, type TableRow } from '@/components/records/table';
import { formValues } from '@/components/records/values';
import { Empty, Figures, Section, Sheetlike } from '@/components/ui/display';
import { Page, param, viewOf, type Search } from '@/components/ui/page';
import { PeriodFilter } from '@/components/ui/period';
import { MATCH_STATUS } from '@/domain/entities';
import { money, number, plural } from '@/domain/format';
import { expectedPayment } from '@/domain/finance';
import { inPeriod, monthsOf, periodOf } from '@/domain/period';
import { dayIn, formatDateTime, formatDay, formatMonth, relativeDay, timeIn } from '@/domain/time';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { readPeriod } from '@/server/period';
import { loadRefereeing, matchIncome, matchName, summarize, type MatchRow } from '@/server/services/refereeing';

export const metadata = { title: 'Arbitraje' };

export default async function Refereeing({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const [cur, tz] = [user.currency, user.timezone];
  const d = await loadRefereeing(ctxOf(user));
  const TABS = [{ key: 'partidos', label: 'Partidos' }, { key: 'cobros', label: 'Cobros pendientes', count: d.unpaid.length }, { key: 'analisis', label: 'Progresión' }];
  const view = await viewOf(searchParams, TABS);
  const now = new Date();
  const today = dayIn(now, tz);
  const period = view === 'cobros' || (await param(searchParams, 'abrir')) ? periodOf('todo', today) : await readPeriod(searchParams, today, 'todo');
  const inside = (m: MatchRow) => inPeriod(dayIn(m.startsAt, tz), period);
  // Las designaciones que faltan por jugar se ven siempre: el periodo filtra lo ya ocurrido.
  const listed = d.matches.filter((m) => inside(m) || (m.status === 'scheduled' && m.startsAt >= now));
  const s = summarize(d.done.filter(inside), tz);
  const months = monthsOf(period, d.done.length ? dayIn(d.done.at(-1)!.startsAt, tz) : null).slice(-24);
  const income = new Map(s.byMonth.map((m) => [m.key, m.income]));
  const row = (m: MatchRow): TableRow => ({
    id: m.id, title: matchName(m), record: formValues('matches', m, tz), muted: m.status === 'cancelled',
    actions: m.status === 'scheduled' && m.startsAt < now ? [{ label: 'Marcar como arbitrado', patch: { status: 'done' }, done: 'Partido marcado como arbitrado.' }] : [],
    cells: {
      name: { v: matchName(m), sub: [m.role, m.venue].filter(Boolean).join(', ') }, date: { v: m.startsAt.toISOString(), text: formatDateTime(m.startsAt, tz) }, comp: { v: m.competition, sub: m.category ?? undefined },
      status: { v: m.status, text: MATCH_STATUS[m.status as keyof typeof MATCH_STATUS], status: true, tone: m.status === 'done' ? 'pos' : m.status === 'scheduled' ? 'info' : 'muted' }, rating: m.selfRating, km: m.travelKm,
      income: { v: matchIncome(m), sub: m.status === 'done' && matchIncome(m) > 0 ? (m.paidAt ? 'Cobrado' : `Previsto ${relativeDay(m.paymentDueOn ?? expectedPayment(dayIn(m.startsAt, tz)), today)}`) : undefined },
    },
  });
  const cols = [{ key: 'name', label: 'Partido' }, { key: 'date', label: 'Fecha', format: 'date' as const }, { key: 'comp', label: 'Competición', minor: true }, { key: 'status', label: 'Estado', minor: true }, { key: 'rating', label: 'Mi nota', format: 'number' as const, minor: true }, { key: 'income', label: 'Importe', format: 'money' as const }];
  const learnings = d.done.filter((m) => inside(m)).filter((m) => m.mistakes || m.learnings).slice(0, 8);
  const rated = [...d.done].reverse().filter((m) => inside(m) && m.selfRating !== null);

  return (
    <Page title="Arbitraje" tabs={TABS} view={view} base="/arbitraje" actions={<>{view !== 'cobros' && d.matches.length > 0 && <PeriodFilter value={period.key} />}<NewButton entity="matches" /></>}>
      {!d.matches.length ? <Sheetlike><Empty title="Sin designaciones" action={<NewButton entity="matches" />}>Apunta tu próximo partido: aparecerá en el calendario, avisará de solapamientos y, al cobrarlo, sumará en Finanzas.</Empty></Sheetlike> : <>
        {view === 'partidos' && <>
          {d.upcoming.length > 0 && <Sheetlike><Section title="Próximos partidos" note={d.upcoming.length > 4 ? `Los 4 primeros de ${d.upcoming.length}` : undefined}><ul className="divide-y divide-line lg:grid lg:grid-cols-2 lg:gap-x-8 lg:divide-y-0">{d.upcoming.slice(0, 4).map((m) => {
            const day = dayIn(m.startsAt, tz);
            return (
              <li key={m.id} className="flex items-center gap-3 py-2.5">
                <div className="w-17 shrink-0"><p className="num text-lg leading-6 font-[560]">{timeIn(m.startsAt, tz)}</p><p className="text-xs text-text-2">{relativeDay(day, today)}</p></div>
                <Link href={`/arbitraje?abrir=${m.id}`} className="min-w-0 flex-1 hover:text-mark"><span className="line-clamp-2 text-base font-[510]">{matchName(m)}</span><span className="block truncate text-xs text-text-2">{[relativeDay(day, today) !== formatDay(day, 'short') && formatDay(day, 'short'), m.role, m.venue].filter(Boolean).join(', ')}</span></Link>
                {m.venue && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(m.venue)}`} target="_blank" rel="noreferrer" aria-label={`Cómo llegar a ${m.venue}, en Google Maps`} className="grid size-10 shrink-0 place-items-center rounded-sm border border-line-strong/60 text-text-2 hover:bg-raised hover:text-text"><MapPin size={16} aria-hidden /></a>}
              </li>
            );
          })}</ul></Section></Sheetlike>}
          <Sheetlike><Figures items={[
            { label: 'Próximo partido', value: d.upcoming[0] ? relativeDay(dayIn(d.upcoming[0].startsAt, tz), today) : 'Ninguno', note: d.upcoming[0] ? `${matchName(d.upcoming[0])}, ${formatDateTime(d.upcoming[0].startsAt, tz)}` : undefined },
            { label: 'Partidos arbitrados', value: s.count, note: s.km ? `${number(s.km, 0)} km de desplazamiento` : undefined }, { label: 'Cobrado', value: money(s.collected, cur), note: 'Ya está en Finanzas' }, { label: 'Pendiente de cobro', value: money(d.pending, cur), note: plural(d.unpaid.length, 'partido', 'partidos'), href: '/arbitraje?vista=cobros' },
            { label: 'Mi valoración media', value: s.self === null ? '–' : number(s.self, 1), note: s.assessor === null ? undefined : `Informadores: ${number(s.assessor, 1)}` },
          ]} /></Sheetlike>
          <Sheetlike><DataTable entity="matches" label="Partidos" empty={<Empty title="Sin partidos en este periodo">Elige otro periodo para ver los {d.matches.length} que tienes registrados.</Empty>} columns={cols} rows={listed.map(row)} sort={{ key: 'date', desc: true }} filters={[{ key: 'status', label: 'Estado', options: Object.entries(MATCH_STATUS).map(([value, label]) => ({ value, label })) }, { key: 'comp', label: 'Competición', options: [...new Set(d.matches.map((m) => m.competition))].sort().map((c) => ({ value: c, label: c })) }]} /></Sheetlike>
        </>}
        {view === 'cobros' && <Sheetlike><DataTable entity="matches" label="Cobros pendientes" empty={<Empty title="Todo cobrado">No queda ningún partido arbitrado por cobrar.</Empty>} searchable={false} columns={cols.filter((c) => !['rating', 'status'].includes(c.key))} rows={d.unpaid.map(row)} sort={{ key: 'date', desc: false }} toolbar={<span className="text-sm">{money(d.pending, cur)} por cobrar. <span className="text-text-2">La fecha prevista es a 30 días del partido, salvo que indiques otra. Para cobrarlo, abre el partido y pon la fecha de cobro y la cuenta.</span></span>} /></Sheetlike>}
        {view === 'analisis' && <>
          <Sheetlike className="hairline-grid lg:grid-cols-2">
            <Section title="Mi valoración por partido"><LineChart points={rated.map((m) => ({ x: dayIn(m.startsAt, tz), y: m.selfRating! }))} format="number" currency={cur} label="Valoración propia de 0 a 10" /></Section>
            <Section title="Ingresos por mes" note="Derechos y desplazamiento, por fecha del partido"><ColumnChart groups={months.map((m) => ({ label: formatMonth(m, 'monthShort'), values: [income.get(m) ?? 0] }))} series={['Ingresos']} format="money" currency={cur} label="Ingresos de arbitraje por mes" /></Section>
          </Sheetlike>
          <Sheetlike><Section title="Por competición" bodyClass=""><DataTable label="Por competición" searchable={false} empty={<p className="px-4 pb-4 text-sm text-text-2">No hay partidos arbitrados en este periodo.</p>} columns={[{ key: 'c', label: 'Competición' }, { key: 'n', label: 'Partidos', format: 'number' }, { key: 'i', label: 'Ingresos', format: 'money' }, { key: 't', label: 'De ellos, viajes', format: 'money', minor: true }, { key: 's', label: 'Mi nota', format: 'number' }, { key: 'a', label: 'Informador', format: 'number', minor: true }]} rows={s.byCompetition.map((c) => ({ id: c.key, title: c.key, cells: { c: c.key, n: c.count, i: c.income, t: c.travel, s: c.self, a: c.assessor } }))} /></Section></Sheetlike>
          <Sheetlike><Section title="Errores y aprendizajes">{learnings.length ? <ul className="divide-y divide-line">{learnings.map((m) => <li key={m.id} className="grid gap-x-6 gap-y-1 py-3 text-sm md:grid-cols-[220px_1fr_1fr]"><div>{matchName(m)}<p className="text-xs text-text-3">{formatDateTime(m.startsAt, tz)}</p></div><p><span className="block text-xs text-text-3">Error</span>{m.mistakes ?? '–'}</p><p><span className="block text-xs text-text-3">Aprendizaje</span>{m.learnings ?? '–'}</p></li>)}</ul> : <p className="py-1 text-sm text-text-2">Al cerrar un partido puedes anotar qué falló y qué has aprendido. El agente arbitral lo usa para proponer entrenamientos.</p>}</Section></Sheetlike>
        </>}
      </>}
    </Page>
  );
}
