import Link from 'next/link';
import { AskBox, CustomizeHome, DemoButton, InsightList } from '@/components/dashboard/widgets';
import { DayRail, type RailItem } from '@/components/dashboard/day-rail';
import { ColumnChart, LineChart } from '@/components/charts/charts';
import { RUN_STATUS } from '@/components/chat/run-status';
import { DoneCheck, NewButton, QuickCreate } from '@/components/records/buttons';
import { LinkButton } from '@/components/ui/button';
import { Empty, Progress, Section, Status, TONE_TEXT } from '@/components/ui/display';
import { endOf } from '@/domain/agenda';
import { money, percent, plural, rMultiple, round2 } from '@/domain/format';
import { PACE_LABEL } from '@/domain/goals';
import { agentName } from '@/domain/modules';
import { DEFAULT_HOME, layoutHome, type HomeBlock } from '@/domain/preferences';
import { addDays, dayIn, formatDay, formatMonth, relativeDay, relativeTime, timeIn } from '@/domain/time';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { loadDashboard, type Dashboard } from '@/server/services/dashboard';
import { matchName } from '@/server/services/refereeing';

const A = ({ href, children }: { href: string; children: React.ReactNode }) => <Link href={href} className="rounded-sm underline decoration-line-strong decoration-1 underline-offset-[3px] hover:decoration-text">{children}</Link>;

/** Resumen del día redactado con reglas: cada frase sale de un dato y enlaza a su origen. */
function Briefing({ d, cur, tz }: { d: Dashboard; cur: string; tz: string }) {
  const { month, previousToDate: prev } = d.overview;
  const last = d.forecast.months.at(-1);
  const [now, next] = [d.ongoing[0], d.upcoming[0]];
  const late = d.tasks.filter((k) => k.dueDate && k.dueDate < d.today).length;
  const parts: React.ReactNode[] = [];
  if (now) parts.push(<>Ahora mismo tienes <A href={now.href}>{now.title}</A>{now.endsAt && dayIn(now.endsAt, tz) === d.today ? <> hasta las {timeIn(now.endsAt, tz)}</> : null}.</>);
  if (next) parts.push(<>{now ? 'Después' : 'Lo próximo es'}{now ? ', ' : ' '}<A href={next.href}>{next.title}</A>, {relativeDay(next.day, d.today)}{next.time && ` a las ${next.time}`}.</>);
  else if (!now) parts.push(<>No tienes compromisos en los próximos 14 días.</>);
  if (d.decisions.length) parts.push(<>Hay <A href="/bandeja">{plural(d.decisions.length, 'decisión esperándote', 'decisiones esperándote')}</A>.</>);
  if (late) parts.push(<>Arrastras <A href="/proyectos?vista=tareas">{plural(late, 'tarea fuera de plazo', 'tareas fuera de plazo')}</A>.</>);
  if (month.income || month.expense) {
    const diff = round2(month.net - prev.net);
    parts.push(<>Este mes {month.net >= 0 ? 'ahorras' : 'gastas por encima de lo que ingresas'} <A href="/finanzas">{money(Math.abs(month.net), cur)}</A>{prev.income || prev.expense ? <>, {money(Math.abs(diff), cur)} {diff >= 0 ? 'mejor' : 'peor'} que a estas alturas del mes pasado</> : null}.</>);
  }
  if (last && d.forecast.basedOnMonths > 0) parts.push(<>Con lo previsto, tu liquidez rondaría <A href="/finanzas?vista=prevision">{money(last.balance, cur, { decimals: 0 })}</A> al cierre de {formatMonth(last.month)}.</>);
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
      <div className="mt-6 flex flex-wrap items-center gap-3"><DemoButton /><LinkButton href="/configuracion?vista=ia">Conectar un modelo de IA</LinkButton><p className="basis-full text-xs text-text-3">La demostración es un entorno aparte con datos inventados: nada de lo que hagas en ella llega a los tuyos.</p></div>
    </div>
  );
}

/** Clases completas: Tailwind solo genera las que encuentra escritas. */
const SPAN: Record<number, string> = { 3: 'lg:col-span-3', 4: 'lg:col-span-4', 5: 'lg:col-span-5', 6: 'lg:col-span-6', 7: 'lg:col-span-7', 8: 'lg:col-span-8', 9: 'lg:col-span-9', 12: 'lg:col-span-12' };
const QUICK = ['transactions', 'tasks', 'events', 'matches', 'trades', 'memories'] as const;
type BlockProps = { d: Dashboard; cur: string; tz: string; now: Date; className: string };

function Priorities({ d, className }: BlockProps) {
  return (
    <Section title="Prioridades del día" href="/proyectos?vista=tareas" note={d.tasks.length ? plural(d.tasks.length, 'tarea pendiente', 'tareas pendientes') : undefined} className={className}>
      {d.priorities.length ? <ul className="divide-y divide-line">{d.priorities.slice(0, 6).map((p) => <li key={p.key} className="flex items-center gap-2.5 py-2">{p.taskId ? <DoneCheck id={p.taskId} title={p.title} done={false} /> : <span aria-hidden className="grid size-4 place-items-center"><span className="size-1.5 rounded-full bg-text-3" /></span>}<Link href={p.href} className="min-w-0 flex-1 hover:text-mark"><span className="block truncate text-sm">{p.title}</span><span className="block truncate text-xs text-text-2"><span className={p.tone && TONE_TEXT[p.tone]}>{p.reason}</span>{p.context && `, ${p.context}`}</span></Link></li>)}</ul>
        : <Empty compact title={d.tasks.length ? 'Nada urge hoy' : 'Todo al día'} action={d.tasks.length ? <LinkButton href="/proyectos?vista=tareas" size="sm">Elegir una tarea</LinkButton> : <NewButton entity="tasks" variant="secondary" size="sm" />}>{d.tasks.length ? 'Ninguna tarea vence pronto ni está marcada como importante.' : undefined}</Empty>}
    </Section>
  );
}
const Decisions = ({ d, className }: BlockProps) => <Section title="Decisiones pendientes" href="/bandeja" note={d.decisions.length ? String(d.decisions.length) : undefined} className={className}><InsightList insights={d.decisions} max={3} empty="No hay nada esperando tu respuesta." /></Section>;
const Alerts = ({ d, className }: BlockProps) => <Section title="Avisos" className={className}><InsightList insights={d.alerts} max={4} /></Section>;

function Commitments({ d, tz, className }: BlockProps) {
  const clash = new Set(d.conflicts.flatMap((c) => [c.a.id, c.b.id]));
  const rail: RailItem[] = [
    ...d.agenda.filter((i) => i.day === d.today && i.time).map((i): RailItem => ({ id: i.id, title: i.title, detail: i.detail, time: i.time!, end: timeIn(new Date(endOf(i)), tz), overnight: dayIn(new Date(endOf(i)), tz) > d.today, href: i.href, kind: i.source === 'match' ? 'match' : 'event', done: i.done, clash: clash.has(i.id) })),
    ...d.automationsToday.map((a): RailItem => ({ id: a.id, title: a.name, time: timeIn(a.nextRunAt!, tz), href: '/automatizaciones', kind: 'automation' })),
  ];
  const running = d.ongoing.filter((i) => i.continues);
  const next = d.upcoming.filter((i) => i.day > d.today).slice(0, 4);
  return (
    <Section title="Hoy" href="/calendario" className={className} note={d.nextAutomation?.nextRunAt ? `Próxima automatización: ${d.nextAutomation.name}, ${relativeDay(dayIn(d.nextAutomation.nextRunAt, tz), d.today)} a las ${timeIn(d.nextAutomation.nextRunAt, tz)}` : undefined}>
      {running.length > 0 && <p className="mb-2 text-sm">En curso: {running.map((i, n) => <span key={i.id}>{n > 0 && ', '}<Link href={i.href} className="hover:underline">{i.title}</Link> <span className="text-text-2">hasta el {formatDay(dayIn(new Date(endOf(i)), tz), 'short')}</span></span>)}</p>}
      <DayRail items={rail} tz={tz} />
      <h3 className="mt-3 text-xs text-text-2">Próximos días</h3>
      {next.length ? <ul className="mt-1 grid gap-x-6 sm:grid-cols-2 xl:grid-cols-4">{next.map((i) => <li key={`${i.source}${i.id}`} className="border-t border-line"><Link href={i.href} className="block py-2 hover:text-mark"><span className="block truncate text-sm">{i.title}</span><span className={`text-xs ${clash.has(i.id) ? 'text-warn' : 'text-text-2'}`}>{relativeDay(i.day, d.today)}{i.time ? `, ${i.time}` : ''}{clash.has(i.id) ? ', se solapa' : ''}</span></Link></li>)}</ul> : <p className="mt-1 text-sm text-text-2">Nada hasta el {formatDay(addDays(d.today, 14), 'short')}.</p>}
    </Section>
  );
}

function Money({ d, cur, className }: BlockProps) {
  const { month, monthAgo } = d.overview;
  const change = monthAgo === null ? null : round2(d.finance.netWorth - monthAgo);
  const { lowest } = d.forecast;
  const ledger = [
    { label: 'Liquidez', value: money(d.finance.liquid, cur), href: '/finanzas' },
    { label: 'Ahorro del mes', value: money(month.net, cur, { signed: true }), href: '/finanzas?vista=movimientos' },
    { label: 'Pendiente de cobro', value: money(d.finance.receivables.filter((r) => r.state !== 'expected').reduce((a, r) => a + r.amount, 0), cur), href: '/arbitraje?vista=cobros' },
    { label: lowest.date === d.today ? 'Mínimo previsto, hoy' : `Mínimo previsto, ${formatDay(lowest.date, 'short')}`, value: money(lowest.balance, cur), href: '/finanzas?vista=prevision', bad: lowest.balance < 0 },
  ];
  return (
    <Section title="Patrimonio" href="/finanzas" className={className}>
      <div className="flex flex-wrap items-baseline gap-x-3"><span className="text-2xl font-[560] tracking-[-0.025em]">{money(d.finance.netWorth, cur)}</span>{change !== null && <span className={`text-sm ${change < 0 ? 'text-neg' : 'text-pos'}`}>{money(change, cur, { signed: true })} en 30 días</span>}</div>
      <LineChart points={d.worth} format="money" currency={cur} label="Evolución del patrimonio" height={190} />
      <dl className="mt-3 grid grid-cols-2 gap-x-6 border-t border-line pt-1 sm:grid-cols-4">{ledger.map((l) => <div key={l.label} className="relative py-2 hover:text-mark"><dt className="truncate text-xs text-text-2"><Link href={l.href} className="after:absolute after:inset-0">{l.label}</Link></dt><dd className={`num text-base font-[510] ${l.bad ? 'text-neg' : ''}`}>{l.value}</dd></div>)}</dl>
    </Section>
  );
}

function TradingBlock({ d, cur, className }: BlockProps) {
  return (
    <Section title="Trading este mes" href="/trading" className={className}>
      {d.trading.any ? <>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 pb-1">{[['Resultado', money(d.trading.month.net, cur, { signed: true })], ['En R', d.trading.month.withRisk ? rMultiple(d.trading.month.totalR) : '–'], ['Aciertos', d.trading.month.winRate === null ? '–' : percent(d.trading.month.winRate, 0)], ['Drawdown', money(d.trading.month.maxDrawdown, cur)]].map(([k, v]) => <div key={k}><dt className="text-xs text-text-2">{k}</dt><dd className="num text-base font-[510]">{v}</dd></div>)}</dl>
        <ColumnChart groups={d.trading.byWeek.map((w) => ({ label: formatDay(w.key, 'short'), values: [w.stats.net] }))} series={['Resultado neto']} format="moneySigned" currency={cur} label="Resultado neto por semana" height={176} bySign />
      </> : <Empty compact title="Sin operaciones" action={<NewButton entity="trades" variant="secondary" size="sm" />}>Tu diario alimenta el rendimiento, el riesgo y las desviaciones del plan.</Empty>}
    </Section>
  );
}

function RefereeingBlock({ d, cur, tz, className }: BlockProps) {
  const r = d.refereeing;
  return (
    <Section title="Arbitraje" href="/arbitraje" className={className}>
      {r.any ? <>
        {r.upcoming.length ? <ul className="divide-y divide-line">{r.upcoming.map((m) => <li key={m.id}><Link href={`/arbitraje?abrir=${m.id}`} className="block py-2 hover:text-mark"><span className="block truncate text-sm">{matchName(m)}</span><span className="text-xs text-text-2">{relativeDay(dayIn(m.startsAt, tz), d.today)}, {timeIn(m.startsAt, tz)}</span></Link></li>)}</ul> : <p className="py-2 text-sm text-text-2">Sin designaciones próximas.</p>}
        <p className="border-t border-line pt-2 text-sm"><Link href="/arbitraje?vista=cobros" className="hover:text-mark">{r.unpaid ? `${money(r.pending, cur)} por cobrar en ${plural(r.unpaid, 'partido', 'partidos')}` : 'Todo cobrado'}</Link></p>
      </> : <Empty compact title="Sin partidos" action={<NewButton entity="matches" variant="secondary" size="sm" />} />}
    </Section>
  );
}

const Goals = ({ d, className }: BlockProps) => (
  <Section title="Objetivos" href="/objetivos" className={className}>
    {d.goals.length ? <ul className="space-y-3 pt-1">{d.goals.slice(0, 4).map((g) => <li key={g.id}><Link href={`/objetivos?abrir=${g.id}`} className="block hover:text-mark"><span className="mb-1.5 flex gap-3 text-sm"><span className="min-w-0 flex-1 truncate">{g.title}</span><span className="num">{percent(g.progress.ratio, 0)}</span></span></Link><Progress value={g.progress.ratio} marker={g.progress.elapsed} label={g.title} tone={g.progress.pace === 'behind' || g.progress.pace === 'overdue' ? 'warn' : 'mark'} /><span className="text-xs text-text-3">{PACE_LABEL[g.progress.pace]}{g.dueDate && `, hasta el ${formatDay(g.dueDate)}`}</span></li>)}</ul> : <Empty compact title="Sin objetivos activos" action={<NewButton entity="goals" variant="secondary" size="sm" />} />}
  </Section>
);
const Projects = ({ d, className }: BlockProps) => (
  <Section title="Proyectos activos" href="/proyectos" className={className}>
    {d.projects.length ? <ul className="divide-y divide-line">{d.projects.slice(0, 5).map((p) => <li key={p.id}><Link href={`/proyectos/${p.id}`} className="block py-2 hover:text-mark"><span className="flex gap-3 text-sm"><span className="min-w-0 flex-1 truncate">{p.name}</span><span className="num text-xs text-text-2">{p.done} de {p.total}</span></span><span className="text-xs text-text-2">{p.next ? `${[p.next.version, p.next.title].filter(Boolean).join(', ')}${p.next.dueDate ? `, ${relativeDay(p.next.dueDate, d.today)}` : ''}` : 'Sin próxima versión'}{p.openBugs > 0 && <span className="text-neg">, {plural(p.openBugs, 'error abierto', 'errores abiertos')}</span>}</span></Link></li>)}</ul> : <Empty compact title="Sin proyectos activos" action={<NewButton entity="projects" variant="secondary" size="sm" />} />}
  </Section>
);
const AgentsBlock = ({ d, tz, now, className }: BlockProps) => (
  <Section title="Actividad de los agentes" href="/agentes?vista=ejecuciones" className={className}>
    {d.runs.length ? <ul className="divide-y divide-line">{d.runs.slice(0, 5).map((r) => <li key={r.id}><Link href={`/ejecuciones/${r.id}`} className="block py-2 hover:text-mark"><span className="flex items-center gap-3 text-sm"><span className="min-w-0 flex-1 truncate">{r.input}</span><Status tone={RUN_STATUS[r.status]?.tone}>{RUN_STATUS[r.status]?.label}</Status></span><span className="text-xs text-text-3">{agentName(r.agentKey)}, {relativeTime(r.createdAt, now, tz)}</span></Link></li>)}</ul> : <Empty compact title="Los agentes aún no han trabajado" action={<LinkButton href="/asistente" size="sm">Abrir el asistente</LinkButton>}>Cada ejecución queda registrada con sus pasos y resultados.</Empty>}
  </Section>
);
const BLOCKS: Record<HomeBlock, (p: BlockProps) => React.ReactNode> = { priorities: Priorities, decisions: Decisions, commitments: Commitments, alerts: Alerts, money: Money, trading: TradingBlock, refereeing: RefereeingBlock, goals: Goals, projects: Projects, agents: AgentsBlock };

export default async function Home() {
  const user = await requireUser();
  const ctx = ctxOf(user);
  const d = await loadDashboard(ctx);
  if (d.empty) return <Welcome name={user.name} />;
  const [cur, tz, now] = [user.currency, ctx.tz, new Date()];
  const home = user.preferences.home;
  return (
    <div className="mx-auto max-w-[1600px] p-4 md:p-6">
      <h1 className="sr-only">Centro de operaciones</h1>
      <div className="hairline-grid overflow-hidden rounded-lg border border-line lg:grid-cols-12">
        <Section className="lg:col-span-8" bodyClass="flex h-full flex-col gap-4 p-4 md:p-6">
          <p className="text-sm text-text-2 first-letter:uppercase">{formatDay(d.today, 'long')}</p>
          <Briefing d={d} cur={cur} tz={tz} />
          <div className="mt-auto space-y-2 pt-2"><AskBox /><p className="text-xs text-text-3">Resumen calculado con tus datos, sin IA.{d.report && <> Último informe: <Link href={`/informes/${d.report.id}`} className="underline underline-offset-2 hover:text-text">{d.report.title}</Link>.</>}</p></div>
        </Section>
        <Section title="Acciones rápidas" action={<CustomizeHome home={home} />} className="lg:col-span-4">
          <ul className="flex gap-2 pt-1 max-lg:-mx-4 max-lg:overflow-x-auto max-lg:px-4 max-lg:pb-1 max-lg:[scrollbar-width:none] lg:grid lg:grid-cols-2">{QUICK.map((k) => <li key={k} className="shrink-0 lg:grid"><QuickCreate entity={k} /></li>)}</ul>
        </Section>
        {layoutHome(home ?? DEFAULT_HOME).map(({ key, span }) => { const Block = BLOCKS[key]; return <Block key={key} d={d} cur={cur} tz={tz} now={now} className={SPAN[span] ?? 'lg:col-span-12'} />; })}
      </div>
    </div>
  );
}
