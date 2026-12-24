import { ColumnChart, LineChart } from '@/components/charts/charts';
import { NewButton } from '@/components/records/buttons';
import { DataTable, type TableRow } from '@/components/records/table';
import { formValues } from '@/components/records/values';
import { Empty, Figures, Section, Sheetlike } from '@/components/ui/display';
import { Page, viewOf, type Search } from '@/components/ui/page';
import { MATCH_STATUS } from '@/domain/entities';
import { money, number, plural } from '@/domain/format';
import { dayIn, formatDateTime, formatMonth, relativeDay } from '@/domain/time';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { loadRefereeing, matchIncome, matchName, type MatchRow } from '@/server/services/refereeing';

export const metadata = { title: 'Arbitraje' };

export default async function Refereeing({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const [cur, tz] = [user.currency, user.timezone];
  const d = await loadRefereeing(ctxOf(user));
  const TABS = [{ key: 'partidos', label: 'Partidos' }, { key: 'cobros', label: 'Cobros pendientes', count: d.unpaid.length }, { key: 'analisis', label: 'Progresión' }];
  const view = await viewOf(searchParams, TABS);
  const now = new Date();
  const today = dayIn(now, tz);
  const row = (m: MatchRow): TableRow => ({
    id: m.id, title: matchName(m), record: formValues('matches', m, tz), muted: m.status === 'cancelled',
    actions: m.status === 'scheduled' && m.startsAt < now ? [{ label: 'Marcar como arbitrado', patch: { status: 'done' }, done: 'Partido marcado como arbitrado.' }] : [],
    cells: {
      name: { v: matchName(m), sub: [m.role, m.venue].filter(Boolean).join(', ') }, date: { v: m.startsAt.toISOString(), text: formatDateTime(m.startsAt, tz) }, comp: { v: m.competition, sub: m.category ?? undefined },
      status: { v: m.status, text: MATCH_STATUS[m.status as keyof typeof MATCH_STATUS], status: true, tone: m.status === 'done' ? 'pos' : m.status === 'scheduled' ? 'info' : 'muted' }, rating: m.selfRating, km: m.travelKm,
      income: { v: matchIncome(m), sub: m.status === 'done' && matchIncome(m) > 0 ? (m.paidAt ? 'Cobrado' : 'Sin cobrar') : undefined },
    },
  });
  const cols = [{ key: 'name', label: 'Partido' }, { key: 'date', label: 'Fecha', format: 'date' as const }, { key: 'comp', label: 'Competición', minor: true }, { key: 'status', label: 'Estado', minor: true }, { key: 'rating', label: 'Mi nota', format: 'number' as const, minor: true }, { key: 'income', label: 'Importe', format: 'money' as const }];
  const learnings = d.done.filter((m) => m.mistakes || m.learnings).slice(0, 8);
  const rated = [...d.done].reverse().filter((m) => m.selfRating !== null);

  return (
    <Page title="Arbitraje" tabs={TABS} view={view} base="/arbitraje" actions={<NewButton entity="matches" />}>
      {!d.matches.length ? <Sheetlike><Empty title="Sin designaciones" action={<NewButton entity="matches" />}>Apunta tu próximo partido: aparecerá en el calendario, avisará de solapamientos y, al cobrarlo, sumará en Finanzas.</Empty></Sheetlike> : <>
        {view === 'partidos' && <>
          <Sheetlike><Figures items={[
            { label: 'Próximo partido', value: d.upcoming[0] ? relativeDay(dayIn(d.upcoming[0].startsAt, tz), today) : 'Ninguno', note: d.upcoming[0] ? `${matchName(d.upcoming[0])}, ${formatDateTime(d.upcoming[0].startsAt, tz)}` : undefined },
            { label: 'Partidos arbitrados', value: d.done.length, note: d.km ? `${number(d.km, 0)} km de desplazamiento` : undefined }, { label: 'Cobrado', value: money(d.collected, cur), note: 'Ya está en Finanzas' }, { label: 'Pendiente de cobro', value: money(d.pending, cur), note: plural(d.unpaid.length, 'partido', 'partidos'), href: '/arbitraje?vista=cobros' },
            { label: 'Mi valoración media', value: d.self === null ? '–' : number(d.self, 1), note: d.assessor === null ? undefined : `Informadores: ${number(d.assessor, 1)}` },
          ]} /></Sheetlike>
          <Sheetlike><DataTable entity="matches" label="Partidos" empty={null} columns={cols} rows={d.matches.map(row)} sort={{ key: 'date', desc: true }} filters={[{ key: 'status', label: 'Estado', options: Object.entries(MATCH_STATUS).map(([value, label]) => ({ value, label })) }, { key: 'comp', label: 'Competición', options: [...new Set(d.matches.map((m) => m.competition))].sort().map((c) => ({ value: c, label: c })) }]} /></Sheetlike>
        </>}
        {view === 'cobros' && <Sheetlike><DataTable entity="matches" label="Cobros pendientes" empty={<Empty title="Todo cobrado">No queda ningún partido arbitrado por cobrar.</Empty>} searchable={false} columns={cols.filter((c) => !['rating', 'status'].includes(c.key))} rows={d.unpaid.map(row)} sort={{ key: 'date', desc: false }} toolbar={<span className="text-sm">{money(d.pending, cur)} por cobrar. <span className="text-text-2">Abre un partido e indica la fecha de cobro y la cuenta.</span></span>} /></Sheetlike>}
        {view === 'analisis' && <>
          <Sheetlike className="hairline-grid lg:grid-cols-2">
            <Section title="Mi valoración por partido"><LineChart points={rated.map((m) => ({ x: dayIn(m.startsAt, tz), y: m.selfRating! }))} format="number" currency={cur} label="Valoración propia de 0 a 10" /></Section>
            <Section title="Ingresos por mes" note="Derechos y desplazamiento, por fecha del partido"><ColumnChart groups={d.byMonth.slice(-12).map((m) => ({ label: formatMonth(m.key, 'monthShort'), values: [m.income] }))} series={['Ingresos']} format="money" currency={cur} label="Ingresos de arbitraje por mes" /></Section>
          </Sheetlike>
          <Sheetlike><Section title="Por competición" bodyClass=""><DataTable label="Por competición" searchable={false} empty={<p className="px-4 pb-4 text-sm text-text-2">Aún no has arbitrado ningún partido.</p>} columns={[{ key: 'c', label: 'Competición' }, { key: 'n', label: 'Partidos', format: 'number' }, { key: 'i', label: 'Ingresos', format: 'money' }, { key: 't', label: 'De ellos, viajes', format: 'money', minor: true }, { key: 's', label: 'Mi nota', format: 'number' }, { key: 'a', label: 'Informador', format: 'number', minor: true }]} rows={d.byCompetition.map((c) => ({ id: c.key, title: c.key, cells: { c: c.key, n: c.count, i: c.income, t: c.travel, s: c.self, a: c.assessor } }))} /></Section></Sheetlike>
          <Sheetlike><Section title="Errores y aprendizajes">{learnings.length ? <ul className="divide-y divide-line">{learnings.map((m) => <li key={m.id} className="grid gap-x-6 gap-y-1 py-3 text-sm md:grid-cols-[220px_1fr_1fr]"><div>{matchName(m)}<p className="text-xs text-text-3">{formatDateTime(m.startsAt, tz)}</p></div><p><span className="block text-xs text-text-3">Error</span>{m.mistakes ?? '–'}</p><p><span className="block text-xs text-text-3">Aprendizaje</span>{m.learnings ?? '–'}</p></li>)}</ul> : <p className="py-1 text-sm text-text-2">Al cerrar un partido puedes anotar qué falló y qué has aprendido. El agente arbitral lo usa para proponer entrenamientos.</p>}</Section></Sheetlike>
        </>}
      </>}
    </Page>
  );
}
