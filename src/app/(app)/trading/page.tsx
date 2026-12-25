import Link from 'next/link';
import { ColumnChart, LineChart, RankBars } from '@/components/charts/charts';
import { NewButton } from '@/components/records/buttons';
import { DataTable, type TableRow } from '@/components/records/table';
import { formValues } from '@/components/records/values';
import { Empty, Figures, Section, Sheetlike } from '@/components/ui/display';
import { Page, param, viewOf, type Search } from '@/components/ui/page';
import { PeriodFilter } from '@/components/ui/period';
import { CAPITAL_KINDS, DIRECTIONS } from '@/domain/entities';
import { money, number, percent, plural, rMultiple } from '@/domain/format';
import { grainOf, inPeriod, periodOf } from '@/domain/period';
import { addDays, addMonths, dayIn, formatDay, formatDateTime, formatMonth, monthOf, weekStart } from '@/domain/time';
import { byPeriod, bySymbol, computeStats, equityCurve, groupStats, netPnl, reviewPlan, rOf, type TradingStats } from '@/domain/trading';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { readPeriod } from '@/server/period';
import { loadTrading } from '@/server/services/trading';

export const metadata = { title: 'Trading' };
const TABS = [{ key: 'diario', label: 'Diario' }, { key: 'analisis', label: 'Análisis' }, { key: 'plan', label: 'Plan y riesgo' }];
const STAT_COLS = (first: string) => [{ key: 'name', label: first }, { key: 'n', label: 'Op.', format: 'number' as const }, { key: 'net', label: 'Neto', format: 'moneySigned' as const }, { key: 'r', label: 'R', format: 'r' as const }, { key: 'wr', label: 'Aciertos', format: 'percent' as const, minor: true }, { key: 'pf', label: 'Profit factor', format: 'number' as const, minor: true }, { key: 'dd', label: 'Drawdown', format: 'money' as const, minor: true }];
const statRow = (id: string, name: string, s: TradingStats): TableRow => ({ id, title: name, cells: { name, n: s.count, net: s.count ? s.net : null, r: s.withRisk ? s.totalR : null, wr: s.winRate, pf: s.profitFactor, dd: s.count ? s.maxDrawdown : null } });

export default async function Trading({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const view = await viewOf(searchParams, TABS);
  const { trades: all, benchmarks, movements, rules, capital, rule, next } = await loadTrading(ctxOf(user));
  const [cur, tz] = [user.currency, user.timezone];
  const today = dayIn(new Date(), tz);
  const period = (await param(searchParams, 'abrir')) || view === 'plan' ? periodOf('todo', today) : await readPeriod(searchParams, today, 'todo');
  // Una operación pertenece al periodo en que se cierra; si sigue abierta, al de su apertura.
  const trades = all.filter((x) => inPeriod(dayIn(x.closedAt ?? x.openedAt, tz), period));
  const first = all.length ? dayIn(all.at(-1)!.openedAt, tz) : null;
  const grain = grainOf(period, first);
  const s = computeStats(trades);
  const within = (a: string, b: string) => all.filter((x) => x.closedAt && dayIn(x.closedAt, tz) >= a && dayIn(x.closedAt, tz) <= b);
  const monday = weekStart(today);
  const month = monthOf(today);
  const plan = reviewPlan(trades);
  const over = new Set(plan.oversized.map((o) => o.id));
  const none = <Sheetlike><Empty title="Tu diario está vacío" action={<NewButton entity="trades" />}>Con el riesgo y el resultado de cada operación, KIRIKI calcula tus R, el profit factor, el drawdown y lo que te cuesta salirte del plan. Solo analiza: nunca envía órdenes.</Empty></Sheetlike>;

  return (
    <Page title="Trading" tabs={TABS} view={view} base="/trading" actions={<>{view !== 'plan' && all.length > 0 && <PeriodFilter value={period.key} />}<NewButton entity="trades" /></>}>
      {view !== 'plan' && !trades.length && (all.length ? <Sheetlike><Empty title="Sin operaciones en este periodo">Elige otro periodo para ver las {all.length} de tu diario.</Empty></Sheetlike> : none)}
      {view === 'diario' && trades.length > 0 && <>
        <Sheetlike>
          <Figures items={[
            { label: 'Resultado neto', value: money(s.net, cur, { signed: true }), tone: s.net < 0 ? 'neg' : 'pos', note: `${plural(s.count, 'operación', 'operaciones')}, ${money(s.fees, cur)} en comisiones` },
            { label: 'Resultado en R', value: s.withRisk ? rMultiple(s.totalR) : '–', note: s.withRisk < s.count ? `Faltan datos de riesgo en ${s.count - s.withRisk}` : 'Sobre el riesgo de cada operación' },
            { label: 'Aciertos', value: s.winRate === null ? '–' : percent(s.winRate), note: `${s.wins} ganadas, ${s.losses} perdidas` }, { label: 'Profit factor', value: s.profitFactor === null ? '–' : number(s.profitFactor), note: s.profitFactor === null ? 'Aún no hay pérdidas' : 'Ganancias entre pérdidas' },
            { label: 'Esperanza', value: s.expectancyR === null ? '–' : rMultiple(s.expectancyR), note: s.expectancy === null ? undefined : `${money(s.expectancy, cur, { signed: true })} por operación` }, { label: 'Drawdown máximo', value: money(s.maxDrawdown, cur), note: 'Desde el máximo acumulado' },
          ]} />
        </Sheetlike>
        <Sheetlike><Section title="Curva de resultados" note={`${period.text}${s.count < 30 ? '. Menos de 30 operaciones: la muestra es pequeña' : ''}`}><LineChart points={equityCurve(trades, tz)} format="money" currency={cur} label="Resultado neto acumulado" height={210} zero /></Section></Sheetlike>
        <Sheetlike><DataTable entity="trades" label="Operaciones" empty={null} sort={{ key: 'opened', desc: true }}
          filters={[{ key: 'symbol', label: 'Instrumento', options: [...new Set(trades.map((x) => x.symbol))].sort().map((x) => ({ value: x, label: x })) }, { key: 'plan', label: 'Plan', options: [{ value: 'si', label: 'Según el plan' }, { value: 'no', label: 'Fuera del plan' }] }]}
          columns={[{ key: 'symbol', label: 'Instrumento' }, { key: 'opened', label: 'Apertura', format: 'date' }, { key: 'dir', label: 'Dirección', minor: true }, { key: 'setup', label: 'Estrategia', minor: true }, { key: 'plan', label: 'Ejecución', minor: true }, { key: 'risk', label: 'Riesgo', format: 'money', minor: true }, { key: 'net', label: 'Neto', format: 'moneySigned' }, { key: 'r', label: 'R', format: 'r' }]}
          rows={trades.map((x) => ({ id: x.id, title: `${x.symbol} del ${formatDateTime(x.openedAt, tz)}`, record: formValues('trades', x, tz), cells: { symbol: { v: x.symbol, sub: x.closedAt ? undefined : 'Abierta' }, opened: { v: x.openedAt.toISOString(), text: formatDateTime(x.openedAt, tz) }, dir: DIRECTIONS[x.direction as keyof typeof DIRECTIONS], setup: x.setup, plan: { v: x.followedPlan ? 'si' : 'no', text: x.followedPlan ? 'Según el plan' : (x.mistakes[0] ?? 'Fuera del plan'), tone: x.followedPlan ? 'muted' : 'warn' }, risk: { v: x.riskAmount, sub: x.riskAmount === null ? undefined : x.riskLimitAtOpen === null ? 'Sin límite ese día' : `Límite ${money(x.riskLimitAtOpen, cur)}`, tone: over.has(x.id) ? 'warn' : undefined }, net: netPnl(x), r: rOf(x) } }))} /></Sheetlike>
      </>}

      {view === 'analisis' && trades.length > 0 && <>
        <Sheetlike><Section title={grain === 'week' ? 'Resultado por semana' : 'Resultado por mes'} note={period.text}><ColumnChart groups={byPeriod(trades, grain, tz, period.to).slice(-24).map((g) => ({ label: grain === 'week' ? formatDay(g.key, 'short') : formatMonth(g.key, 'monthShort'), values: [g.stats.net] }))} series={['Neto']} format="moneySigned" currency={cur} label={`Resultado neto por ${grain === 'week' ? 'semana' : 'mes'}`} bySign /></Section></Sheetlike>
        <Sheetlike><Section title="Comparar periodos" bodyClass=""><DataTable label="Comparación de periodos" searchable={false} empty={null} columns={STAT_COLS('Periodo')} rows={[statRow('w0', 'Esta semana', computeStats(within(monday, today))), statRow('w1', 'Semana anterior', computeStats(within(addDays(monday, -7), addDays(monday, -1)))), statRow('m0', 'Este mes', computeStats(within(`${month}-01`, today))), statRow('m1', 'Mes anterior', computeStats(within(`${addMonths(month, -1)}-01`, addDays(`${month}-01`, -1))))]} /></Section></Sheetlike>
        <Sheetlike className="hairline-grid xl:grid-cols-2">
          <Section title="Por instrumento" bodyClass=""><DataTable label="Por instrumento" searchable={false} empty={null} columns={STAT_COLS('Instrumento')} rows={bySymbol(trades).map((g) => statRow(g.key, g.key, g.stats))} /></Section>
          <Section title="Por estrategia" bodyClass=""><DataTable label="Por estrategia" searchable={false} empty={null} columns={STAT_COLS('Estrategia')} rows={groupStats(trades, (x) => x.setup ?? 'Sin indicar').sort((a, b) => b.stats.net - a.stats.net).map((g) => statRow(g.key, g.key, g.stats))} /></Section>
        </Sheetlike>
      </>}

      {view === 'plan' && <>
        <Sheetlike className="hairline-grid lg:grid-cols-12">
          <Section title="Capital de trading" className="lg:col-span-7" action={<NewButton entity="capital" variant="ghost" size="sm" />}>
            {capital ? <>
              <p className="flex flex-wrap items-baseline gap-x-3"><span className="text-2xl font-[560] tracking-[-0.025em]">{money(capital.equity, cur)}</span><span className="text-sm text-text-2">propio más resultados, base del límite de riesgo</span></p>
              <dl className="mt-3 grid grid-cols-2 gap-x-6 border-t border-line pt-1 sm:grid-cols-4">{[['Aportado', money(capital.deposits, cur)], ['Retirado', money(capital.withdrawals, cur)], ['Resultado de operaciones', money(capital.results, cur, { signed: true })], ['Bonos, aparte', money(capital.bonus, cur)]].map(([k, v]) => <div key={k} className="py-2"><dt className="text-xs text-text-2">{k}</dt><dd className="num text-base font-[510]">{v}</dd></div>)}</dl>
              {capital.bonus > 0 && <p className="text-xs text-text-3">Con los bonos, la cuenta del bróker mostraría {money(capital.total, cur)}. No son tuyos hasta que se liberan y no amplían tu límite.</p>}
            </> : <Empty compact title="Sin capital registrado" action={<NewButton entity="capital" defaults={{ kind: 'opening' }}>Anotar capital inicial</NewButton>}>Con tu capital y una regla de riesgo, cada operación guarda el límite que tenía al abrirse.</Empty>}
          </Section>
          <Section title="Límite de riesgo" className="lg:col-span-5" action={<NewButton entity="riskRules" variant="ghost" size="sm" />}>
            {rule ? <p className="text-sm"><span className="text-xl font-[560]">{number(rule.maxRiskPercent)} %</span> por operación{next.riskLimitAtOpen !== null && <>, {money(next.riskLimitAtOpen, cur)} en la próxima</>}.</p> : <p className="text-sm text-text-2">Sin regla vigente. Las operaciones que abras no se podrán comparar con un límite.</p>}
            {plan.oversized.length > 0 && <><p className="mt-3 text-sm text-warn">{plural(plan.oversized.length, 'operación superó', 'operaciones superaron')} el límite que tenía al abrirse.</p><ul className="mt-1 divide-y divide-line">{plan.oversized.slice(0, 5).map((o) => <li key={o.id}><Link href={`/trading?abrir=${o.id}`} className="flex gap-3 py-1.5 text-sm hover:text-mark"><span className="min-w-0 flex-1 truncate">{o.symbol}</span><span className="num">{money(o.risk, cur)} sobre {money(o.limit, cur)}</span></Link></li>)}</ul></>}
            <p className="mt-2 text-xs text-text-3">{plan.checked ? `${plural(plan.checked, 'operación comprobada', 'operaciones comprobadas')} con el capital y la regla de su día.` : 'Ninguna operación tiene todavía riesgo y límite que comparar.'}{plan.unknown > 0 && ` En ${plan.unknown} falta algún dato.`}</p>
          </Section>
          <Section title="Dentro y fuera del plan" bodyClass="" className="lg:col-span-12">{plan.onPlan.count + plan.offPlan.count ? <DataTable label="Disciplina" searchable={false} empty={null} columns={STAT_COLS('Ejecución')} rows={[statRow('on', 'Según el plan', plan.onPlan), statRow('off', 'Fuera del plan', plan.offPlan)]} /> : <p className="px-4 pb-4 text-sm text-text-2">Aún no hay operaciones cerradas que comparar.</p>}</Section>
          <Section title="Coste de cada error" className="lg:col-span-12">{plan.mistakes.length ? <RankBars bars={plan.mistakes.map((m) => ({ label: `${m.name}, ${plural(m.count, 'vez', 'veces')}`, value: m.net }))} format="moneySigned" currency={cur} /> : <p className="py-1 text-sm text-text-2">No has anotado errores de ejecución. Al registrar una operación puedes marcar qué falló.</p>}</Section>
        </Sheetlike>
        {movements.length > 0 && <Sheetlike><Section title="Movimientos de capital" note="Depósitos, retiradas y bonos. El resultado de las operaciones se suma solo" bodyClass=""><DataTable entity="capital" label="Movimientos de capital" searchable={false} empty={null} sort={{ key: 'at', desc: true }} columns={[{ key: 'kind', label: 'Tipo' }, { key: 'at', label: 'Fecha', format: 'date' }, { key: 'notes', label: 'Notas', minor: true }, { key: 'amount', label: 'Importe', format: 'moneySigned' }]}
          rows={movements.map((m) => { const kind = CAPITAL_KINDS[m.kind as keyof typeof CAPITAL_KINDS]; return { id: m.id, title: `${kind} del ${formatDateTime(m.at, tz)}`, record: formValues('capital', m, tz), cells: { kind, at: { v: m.at.toISOString(), text: formatDateTime(m.at, tz) }, notes: m.notes, amount: m.kind === 'withdrawal' || m.kind === 'bonus_removed' ? -m.amount : m.amount } }; })} /></Section></Sheetlike>}
        {rules.length > 0 && <Sheetlike><Section title="Reglas de riesgo" note="Cambiar la regla no altera las operaciones anteriores" bodyClass=""><DataTable entity="riskRules" label="Reglas de riesgo" searchable={false} empty={null} sort={{ key: 'since', desc: true }} columns={[{ key: 'pct', label: 'Riesgo máximo' }, { key: 'since', label: 'Vigente desde', format: 'date' }, { key: 'notes', label: 'Notas', minor: true }]}
          rows={rules.map((r) => ({ id: r.id, title: `regla del ${number(r.maxRiskPercent)} %`, record: formValues('riskRules', r, tz), cells: { pct: { v: r.maxRiskPercent, text: `${number(r.maxRiskPercent)} %` }, since: { v: r.since.toISOString(), text: `${formatDateTime(r.since, tz)}${r.id === rule?.id ? ', vigente' : ''}` }, notes: r.notes } }))} /></Section></Sheetlike>}
        <Sheetlike><Section title="Referencias" action={<NewButton entity="benchmarks" variant="ghost" size="sm" />} note="Tu rendimiento real frente a tu backtest o tu plan" bodyClass=""><DataTable entity="benchmarks" label="Referencias" searchable={false} empty={<Empty title="Sin referencias" action={<NewButton entity="benchmarks" />}>Guarda las métricas de tu backtest o de tu plan para comparar con lo que ocurre de verdad.</Empty>}
          columns={[{ key: 'name', label: 'Referencia' }, { key: 'wr', label: 'Aciertos', format: 'percent' }, { key: 'pf', label: 'Profit factor', format: 'number' }, { key: 'e', label: 'Esperanza', format: 'r' }]}
          rows={benchmarks.length ? [{ id: 'real', title: 'Real', cells: { name: `Real, ${plural(s.count, 'operación', 'operaciones')}`, wr: s.winRate, pf: s.profitFactor, e: s.expectancyR } }, ...benchmarks.map((b) => ({ id: b.id, title: b.name, record: formValues('benchmarks', b, tz), cells: { name: b.name, wr: b.winRate === null ? null : b.winRate / 100, pf: b.profitFactor, e: b.expectancyR } }))] : []} /></Section></Sheetlike>
      </>}
    </Page>
  );
}
