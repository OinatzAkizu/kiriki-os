import Link from 'next/link';
import { AskBox, Alerts, DemoButton } from '@/components/dashboard/widgets';
import { DayRail, type RailItem } from '@/components/dashboard/day-rail';
import { ColumnChart, LineChart } from '@/components/charts/charts';
import { RUN_STATUS } from '@/components/chat/run-status';
import { DoneCheck, NewButton } from '@/components/records/buttons';
import { LinkButton } from '@/components/ui/button';
import { Empty, Progress, Section, Status } from '@/components/ui/display';
import { money, percent, plural, rMultiple } from '@/domain/format';
import { PACE_LABEL } from '@/domain/goals';
import { agentName } from '@/domain/modules';
import { addDays, formatDay, formatMonth, relativeDay, relativeTime, timeIn } from '@/domain/time';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { loadDashboard, type Dashboard } from '@/server/services/dashboard';

const A = ({ href, children }: { href: string; children: React.ReactNode }) => <Link href={href} className="rounded-sm underline decoration-line-strong decoration-1 underline-offset-[3px] hover:decoration-text">{children}</Link>;

/** Resumen del día redactado con reglas: cada frase sale de un dato y enlaza a su origen. */
function Briefing({ d, cur }: { d: Dashboard; cur: string }) {
  const today = d.agenda.filter((i) => i.day === d.today && !i.done);
  const timed = today.filter((i) => i.time);
  const { month, previousToDate: prev } = d.overview;
  const late = d.tasks.filter((k) => k.dueDate && k.dueDate < d.today);
  const last = d.forecast.months.at(-1);
  const parts: React.ReactNode[] = [];
  parts.push(today.length ? <>Hoy tienes <A href="/calendario">{plural(today.length, 'compromiso', 'compromisos')}</A>{timed[0] && <>; {timed.length > 1 ? 'el primero, ' : ''}{timed[0].title} a las {timed[0].time}</>}.</> : <>Hoy no tienes compromisos en la <A href="/calendario">agenda</A>.</>);
  if (month.income || month.expense) {
    const diff = month.net - prev.net;
    parts.push(<>Este mes {month.net >= 0 ? 'ahorras' : 'gastas por encima de lo que ingresas'} <A href="/finanzas">{money(Math.abs(month.net), cur)}</A>{prev.income || prev.expense ? <>, {money(Math.abs(diff), cur)} {diff >= 0 ? 'mejor' : 'peor'} que a estas alturas del mes pasado</> : null}.</>);
  }
  if (d.trading.month.count) parts.push(<>En trading llevas <A href="/trading">{money(d.trading.month.net, cur, { signed: true })}</A> en {plural(d.trading.month.count, 'operación', 'operaciones')}.</>);
  if (late.length) parts.push(<>Hay <A href="/proyectos?vista=tareas">{plural(late.length, 'tarea fuera de plazo', 'tareas fuera de plazo')}</A>.</>);
  if (last && d.forecast.basedOnMonths > 0) parts.push(<>Si mantienes el ritmo, tu liquidez rondaría <A href="/finanzas?vista=prevision">{money(last.balance, cur, { decimals: 0 })}</A> en {formatMonth(last.month)}.</>);
  return <p className="max-w-[68ch] text-lg text-pretty">{parts.map((p, i) => <span key={i}>{p} </span>)}</p>;
}

function Welcome({ name }: { name: string }) {
  return (
    <div className="mx-auto max-w-[760px] px-4 py-10 md:py-16">
      <h1 className="text-2xl tracking-[-0.02em]">{name}, empecemos por tus datos</h1>
      <p className="mt-2 max-w-[60ch] text-base text-text-2">KIRIKI solo trabaja con lo que tú registras. Con una cuenta y un par de movimientos ya puede calcular tu patrimonio; el resto de áreas se conectan solas.</p>
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {([['accounts', 'Añade tus cuentas', 'Con su saldo de hoy. Es la base del patrimonio, la liquidez y la previsión.'], ['matches', 'Apunta tu próxima designación', 'Al cobrarla, el ingreso aparece en Finanzas sin volver a escribirlo.'], ['projects', 'Crea un proyecto', 'Con versiones y tareas para saber siempre qué toca.'], ['goals', 'Define un objetivo', 'Puede medirse solo con tus datos: ahorro, partidos, R acumuladas.']] as const).map(([k, t, x]) => <li key={k} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1 basis-64"><h2 className="text-sm">{t}</h2><p className="text-sm text-text-2">{x}</p></div><NewButton entity={k} variant="secondary" /></li>)}
      </ul>
      <div className="mt-6 flex flex-wrap items-center gap-3"><DemoButton /><LinkButton href="/configuracion?vista=ia">Conectar un modelo de IA</LinkButton><p className="basis-full text-xs text-text-3">La demostración usa datos inventados, siempre marcados como tales. Se quita con un clic.</p></div>
    </div>
  );
}

export default async function Home() {
  const user = await requireUser();
  const ctx = ctxOf(user);
  const d = await loadDashboard(ctx);
  if (d.empty) return <Welcome name={user.name} />;
  const cur = user.currency;
  const { month, monthAgo } = d.overview;
  const clash = new Set(d.conflicts.flatMap((c) => [c.a.id, c.b.id]));
  const rail: RailItem[] = [
    ...d.agenda.filter((i) => i.day === d.today && i.time).map((i): RailItem => ({ id: i.id, title: i.title, detail: i.detail, time: i.time!, end: i.endsAt ? timeIn(i.endsAt, ctx.tz) : undefined, href: i.href, kind: i.source === 'match' ? 'match' : 'event', done: i.done, clash: clash.has(i.id) })),
    ...d.automationsToday.map((a): RailItem => ({ id: a.id, title: a.name, time: timeIn(a.nextRunAt!, ctx.tz), href: '/automatizaciones', kind: 'automation' })),
  ];
  const allDay = d.agenda.filter((i) => i.day === d.today && !i.time && !i.done);
  const next = d.agenda.filter((i) => !i.done && i.day > d.today && i.source !== 'task').slice(0, 5);
  const change = monthAgo === null ? null : d.finance.netWorth - monthAgo;
  const last = d.forecast.months.at(-1);
  const now = new Date();
  const ledger: { label: string; value: string; note?: string; href: string }[] = [
    { label: 'Liquidez', value: money(d.finance.liquid, cur), href: '/finanzas' },
    { label: 'Inversiones', value: money(d.finance.invested, cur), href: '/finanzas?vista=inversiones' },
    { label: 'Ingresos del mes', value: money(month.income, cur), href: '/finanzas?vista=movimientos' },
    { label: 'Gastos del mes', value: money(month.expense, cur), href: '/finanzas?vista=movimientos' },
    { label: 'Pendiente de cobro', value: money(d.finance.receivables.reduce((a, r) => a + r.amount, 0), cur), href: '/arbitraje?vista=cobros' },
    ...(last ? [{ label: `Liquidez prevista, ${formatMonth(last.month, 'monthShort')}`, value: money(last.balance, cur), note: 'estimación', href: '/finanzas?vista=prevision' }] : []),
  ];

  return (
    <div className="mx-auto max-w-[1600px] p-4 md:p-6">
      <h1 className="sr-only">Centro de operaciones</h1>
      <div className="hairline-grid overflow-hidden rounded-lg border border-line lg:grid-cols-12">
        <Section className="lg:col-span-8" bodyClass="flex h-full flex-col gap-4 p-4 md:p-6">
          <p className="text-sm text-text-2 first-letter:uppercase">{formatDay(d.today, 'long')}</p>
          <Briefing d={d} cur={cur} />
          <div className="mt-auto space-y-2 pt-2"><AskBox /><p className="text-xs text-text-3">Resumen calculado con tus datos, sin IA.{d.report && <> Último informe: <Link href={`/informes/${d.report.id}`} className="underline underline-offset-2 hover:text-text">{d.report.title}</Link>.</>}</p></div>
        </Section>
        <Section title="Avisos" className="lg:col-span-4"><Alerts insights={d.insights} max={3} /></Section>

        <Section title="Hoy" href="/calendario" className="lg:col-span-12" note={d.nextAutomation?.nextRunAt ? `Próxima automatización: ${d.nextAutomation.name}, ${relativeDay(d.nextAutomation.nextRunAt.toLocaleDateString('sv-SE', { timeZone: ctx.tz }), d.today)} a las ${timeIn(d.nextAutomation.nextRunAt, ctx.tz)}` : undefined}>
          <DayRail items={rail} tz={ctx.tz} />
          {allDay.length > 0 && <p className="mt-2 text-xs text-text-2">Para hoy, sin hora: {allDay.slice(0, 5).map((i, n) => <span key={i.id}>{n > 0 && ', '}<Link href={i.href} className="hover:text-text hover:underline">{i.title}</Link></span>)}</p>}
        </Section>

        <Section title="Patrimonio" href="/finanzas" className="lg:col-span-8">
          <div className="flex flex-wrap items-baseline gap-x-3"><span className="text-2xl font-[560] tracking-[-0.025em]">{money(d.finance.netWorth, cur)}</span>{change !== null && <span className={`text-sm ${change < 0 ? 'text-neg' : 'text-pos'}`}>{money(change, cur, { signed: true })} en 30 días</span>}</div>
          <LineChart points={d.worth} format="money" currency={cur} label="Evolución del patrimonio" height={210} />
        </Section>
        <Section className="lg:col-span-4" bodyClass="flex h-full flex-col justify-center px-4 py-2">
          <dl className="divide-y divide-line">{ledger.map((l) => <div key={l.label} className="relative flex items-baseline gap-3 py-2.5 hover:text-mark"><dt className="min-w-0 flex-1 text-sm"><Link href={l.href} className="after:absolute after:inset-0">{l.label}</Link>{l.note && <span className="ml-1.5 text-xs text-text-3">{l.note}</span>}</dt><dd className="num text-base font-[510]">{l.value}</dd></div>)}</dl>
        </Section>

        <Section title="Trading este mes" href="/trading" className="lg:col-span-5">
          {d.trading.any ? <>
            <dl className="flex flex-wrap gap-x-6 gap-y-1 pb-1">{[['Resultado', money(d.trading.month.net, cur, { signed: true })], ['En R', d.trading.month.withRisk ? rMultiple(d.trading.month.totalR) : '–'], ['Aciertos', d.trading.month.winRate === null ? '–' : percent(d.trading.month.winRate, 0)], ['Drawdown', money(d.trading.month.maxDrawdown, cur)]].map(([k, v]) => <div key={k}><dt className="text-xs text-text-2">{k}</dt><dd className="num text-base font-[510]">{v}</dd></div>)}</dl>
            <ColumnChart groups={d.trading.byWeek.map((w) => ({ label: formatDay(w.key, 'short'), values: [w.stats.net] }))} series={['Resultado neto']} format="moneySigned" currency={cur} label="Resultado neto por semana" height={176} bySign />
          </> : <Empty compact title="Sin operaciones" action={<NewButton entity="trades" variant="secondary" size="sm" />}>Tu diario alimenta el rendimiento, el riesgo y las desviaciones del plan.</Empty>}
        </Section>
        <Section title="Próximos compromisos" href="/calendario" className="lg:col-span-3">
          {next.length ? <ul className="divide-y divide-line">{next.map((i) => <li key={`${i.source}${i.id}`}><Link href={i.href} className="block py-2 hover:text-mark"><span className="block truncate text-sm">{i.title}</span><span className={`text-xs ${clash.has(i.id) ? 'text-warn' : 'text-text-2'}`}>{relativeDay(i.day, d.today)}{i.time ? `, ${i.time}` : ''}{clash.has(i.id) ? ', se solapa' : ''}</span></Link></li>)}</ul> : <Empty compact title={`Nada hasta el ${formatDay(addDays(d.today, 14), 'short')}`} action={<NewButton entity="events" variant="secondary" size="sm" />} />}
        </Section>
        <Section title="Tareas" href="/proyectos?vista=tareas" note={d.tasks.length ? `${d.tasks.length} pendientes` : undefined} className="lg:col-span-4">
          {d.tasks.length ? <ul className="divide-y divide-line">{d.tasks.slice(0, 5).map((k) => <li key={k.id} className="flex items-center gap-2.5 py-2"><DoneCheck id={k.id} title={k.title} done={false} /><Link href={`/proyectos?vista=tareas&abrir=${k.id}`} className="min-w-0 flex-1 hover:text-mark"><span className="block truncate text-sm">{k.title}</span>{k.project && <span className="block truncate text-xs text-text-3">{k.project}</span>}</Link>{k.dueDate && <span className={`shrink-0 text-xs ${k.dueDate < d.today ? 'text-neg' : 'text-text-2'}`}>{relativeDay(k.dueDate, d.today)}</span>}</li>)}</ul> : <Empty compact title="Todo al día" action={<NewButton entity="tasks" variant="secondary" size="sm" />} />}
        </Section>

        <Section title="Objetivos" href="/objetivos" className="lg:col-span-4">
          {d.goals.length ? <ul className="space-y-3 pt-1">{d.goals.slice(0, 4).map((g) => <li key={g.id}><Link href={`/objetivos?abrir=${g.id}`} className="block hover:text-mark"><span className="mb-1.5 flex gap-3 text-sm"><span className="min-w-0 flex-1 truncate">{g.title}</span><span className="num">{percent(g.progress.ratio, 0)}</span></span></Link><Progress value={g.progress.ratio} marker={g.progress.elapsed} label={g.title} tone={g.progress.pace === 'behind' || g.progress.pace === 'overdue' ? 'warn' : 'mark'} /><span className="text-xs text-text-3">{PACE_LABEL[g.progress.pace]}{g.dueDate && `, hasta el ${formatDay(g.dueDate)}`}</span></li>)}</ul> : <Empty compact title="Sin objetivos activos" action={<NewButton entity="goals" variant="secondary" size="sm" />} />}
        </Section>
        <Section title="Proyectos activos" href="/proyectos" className="lg:col-span-4">
          {d.projects.length ? <ul className="divide-y divide-line">{d.projects.slice(0, 5).map((p) => <li key={p.id}><Link href={`/proyectos/${p.id}`} className="block py-2 hover:text-mark"><span className="flex gap-3 text-sm"><span className="min-w-0 flex-1 truncate">{p.name}</span><span className="num text-xs text-text-2">{p.done} de {p.total}</span></span><span className="text-xs text-text-2">{p.next ? `${[p.next.version, p.next.title].filter(Boolean).join(', ')}${p.next.dueDate ? `, ${relativeDay(p.next.dueDate, d.today)}` : ''}` : 'Sin próxima versión'}{p.openBugs > 0 && <span className="text-neg">, {plural(p.openBugs, 'error abierto', 'errores abiertos')}</span>}</span></Link></li>)}</ul> : <Empty compact title="Sin proyectos activos" action={<NewButton entity="projects" variant="secondary" size="sm" />} />}
        </Section>
        <Section title="Actividad de los agentes" href="/agentes?vista=ejecuciones" className="lg:col-span-4">
          {d.runs.length ? <ul className="divide-y divide-line">{d.runs.slice(0, 5).map((r) => <li key={r.id}><Link href={`/ejecuciones/${r.id}`} className="block py-2 hover:text-mark"><span className="flex items-center gap-3 text-sm"><span className="min-w-0 flex-1 truncate">{r.input}</span><Status tone={RUN_STATUS[r.status]?.tone}>{RUN_STATUS[r.status]?.label}</Status></span><span className="text-xs text-text-3">{agentName(r.agentKey)}, {relativeTime(r.createdAt, now, ctx.tz)}</span></Link></li>)}</ul> : <Empty compact title="Los agentes aún no han trabajado" action={<LinkButton href="/asistente" size="sm">Abrir el asistente</LinkButton>}>Cada ejecución queda registrada con sus pasos y resultados.</Empty>}
        </Section>
      </div>
    </div>
  );
}
