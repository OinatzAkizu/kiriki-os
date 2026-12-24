import { ColumnChart, LineChart, RankBars } from '@/components/charts/charts';
import { NewButton } from '@/components/records/buttons';
import { DataTable, type TableRow } from '@/components/records/table';
import { formValues } from '@/components/records/values';
import { RiskForm } from '@/components/trading/risk-form';
import { Empty, Figures, Section, Sheetlike } from '@/components/ui/display';
import { Page, viewOf, type Search } from '@/components/ui/page';
import { DIRECTIONS } from '@/domain/entities';
import { money, number, percent, plural, rMultiple } from '@/domain/format';
import { addDays, addMonths, dayIn, formatDay, formatDateTime, formatMonth, monthOf, weekStart } from '@/domain/time';
import { byPeriod, bySymbol, computeStats, equityCurve, groupStats, netPnl, reviewPlan, rOf, type TradingStats } from '@/domain/trading';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { loadTrading } from '@/server/services/trading';

export const metadata = { title: 'Trading' };
const TABS = [{ key: 'diario', label: 'Diario' }, { key: 'analisis', label: 'Análisis' }, { key: 'plan', label: 'Plan y riesgo' }];
const STAT_COLS = (first: string) => [{ key: 'name', label: first }, { key: 'n', label: 'Op.', format: 'number' as const }, { key: 'net', label: 'Neto', format: 'moneySigned' as const }, { key: 'r', label: 'R', format: 'r' as const }, { key: 'wr', label: 'Aciertos', format: 'percent' as const, minor: true }, { key: 'pf', label: 'Profit factor', format: 'number' as const, minor: true }, { key: 'dd', label: 'Drawdown', format: 'money' as const, minor: true }];
const statRow = (id: string, name: string, s: TradingStats): TableRow => ({ id, title: name, cells: { name, n: s.count, net: s.count ? s.net : null, r: s.withRisk ? s.totalR : null, wr: s.winRate, pf: s.profitFactor, dd: s.count ? s.maxDrawdown : null } });

export default async function Trading({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const view = await viewOf(searchParams, TABS);
  const { trades, benchmarks, capital, maxRisk } = await loadTrading(ctxOf(user));
  const [cur, tz] = [user.currency, user.timezone];
  const today = dayIn(new Date(), tz);
  const s = computeStats(trades);
  const within = (a: string, b: string) => trades.filter((x) => x.closedAt && dayIn(x.closedAt, tz) >= a && dayIn(x.closedAt, tz) <= b);
  const monday = weekStart(today);
  const month = monthOf(today);
  const plan = reviewPlan(trades, capital, maxRisk);
  const none = <Sheetlike><Empty title="Tu diario está vacío" action={<NewButton entity="trades" />}>Con el riesgo y el resultado de cada operación, KIRIKI calcula tus R, el profit factor, el drawdown y lo que te cuesta salirte del plan. Solo analiza: nunca envía órdenes.</Empty></Sheetlike>;

  return (
    <Page title="Trading" tabs={TABS} view={view} base="/trading" actions={<NewButton entity={view === 'plan' ? 'benchmarks' : 'trades'} />}>
      {view !== 'plan' && !trades.length && none}
      {view === 'diario' && trades.length > 0 && <>
        <Sheetlike>
          <Figures items={[
            { label: 'Resultado neto', value: money(s.net, cur, { signed: true }), tone: s.net < 0 ? 'neg' : 'pos', note: `${plural(s.count, 'operación', 'operaciones')}, ${money(s.fees, cur)} en comisiones` },
            { label: 'Resultado en R', value: s.withRisk ? rMultiple(s.totalR) : '–', note: s.withRisk < s.count ? `Faltan datos de riesgo en ${s.count - s.withRisk}` : 'Sobre el riesgo de cada operación' },
            { label: 'Aciertos', value: s.winRate === null ? '–' : percent(s.winRate), note: `${s.wins} ganadas, ${s.losses} perdidas` }, { label: 'Profit factor', value: s.profitFactor === null ? '–' : number(s.profitFactor), note: s.profitFactor === null ? 'Aún no hay pérdidas' : 'Ganancias entre pérdidas' },
            { label: 'Esperanza', value: s.expectancyR === null ? '–' : rMultiple(s.expectancyR), note: s.expectancy === null ? undefined : `${money(s.expectancy, cur, { signed: true })} por operación` }, { label: 'Drawdown máximo', value: money(s.maxDrawdown, cur), note: capital ? `${percent(s.maxDrawdown / capital)} del capital` : undefined },
          ]} />
        </Sheetlike>
        <Sheetlike><Section title="Curva de resultados" note={s.count < 30 ? 'Menos de 30 operaciones: la muestra es pequeña' : undefined}><LineChart points={equityCurve(trades, tz)} format="money" currency={cur} label="Resultado neto acumulado" height={210} zero /></Section></Sheetlike>
        <Sheetlike><DataTable entity="trades" label="Operaciones" empty={null} sort={{ key: 'opened', desc: true }}
          filters={[{ key: 'symbol', label: 'Instrumento', options: [...new Set(trades.map((x) => x.symbol))].sort().map((x) => ({ value: x, label: x })) }, { key: 'plan', label: 'Plan', options: [{ value: 'si', label: 'Según el plan' }, { value: 'no', label: 'Fuera del plan' }] }]}
          columns={[{ key: 'symbol', label: 'Instrumento' }, { key: 'opened', label: 'Apertura', format: 'date' }, { key: 'dir', label: 'Dirección', minor: true }, { key: 'setup', label: 'Estrategia', minor: true }, { key: 'plan', label: 'Ejecución', minor: true }, { key: 'risk', label: 'Riesgo', format: 'money', minor: true }, { key: 'net', label: 'Neto', format: 'moneySigned' }, { key: 'r', label: 'R', format: 'r' }]}
          rows={trades.map((x) => ({ id: x.id, title: `${x.symbol} del ${formatDateTime(x.openedAt, tz)}`, record: formValues('trades', x, tz), cells: { symbol: { v: x.symbol, sub: x.closedAt ? undefined : 'Abierta' }, opened: { v: x.openedAt.toISOString(), text: formatDateTime(x.openedAt, tz) }, dir: DIRECTIONS[x.direction as keyof typeof DIRECTIONS], setup: x.setup, plan: { v: x.followedPlan ? 'si' : 'no', text: x.followedPlan ? 'Según el plan' : (x.mistakes[0] ?? 'Fuera del plan'), tone: x.followedPlan ? 'muted' : 'warn' }, risk: x.riskAmount, net: netPnl(x), r: rOf(x) } }))} /></Sheetlike>
      </>}

      {view === 'analisis' && trades.length > 0 && <>
        <Sheetlike className="hairline-grid lg:grid-cols-2">
          <Section title="Resultado por semana"><ColumnChart groups={byPeriod(trades, 'week', tz).slice(-14).map((g) => ({ label: formatDay(g.key, 'short'), values: [g.stats.net] }))} series={['Neto']} format="moneySigned" currency={cur} label="Resultado neto por semana" bySign /></Section>
          <Section title="Resultado por mes"><ColumnChart groups={byPeriod(trades, 'month', tz).slice(-12).map((g) => ({ label: formatMonth(g.key, 'monthShort'), values: [g.stats.net] }))} series={['Neto']} format="moneySigned" currency={cur} label="Resultado neto por mes" bySign /></Section>
        </Sheetlike>
        <Sheetlike><Section title="Comparar periodos" bodyClass=""><DataTable label="Comparación de periodos" searchable={false} empty={null} columns={STAT_COLS('Periodo')} rows={[statRow('w0', 'Esta semana', computeStats(within(monday, today))), statRow('w1', 'Semana anterior', computeStats(within(addDays(monday, -7), addDays(monday, -1)))), statRow('m0', 'Este mes', computeStats(within(`${month}-01`, today))), statRow('m1', 'Mes anterior', computeStats(within(`${addMonths(month, -1)}-01`, addDays(`${month}-01`, -1))))]} /></Section></Sheetlike>
        <Sheetlike className="hairline-grid xl:grid-cols-2">
          <Section title="Por instrumento" bodyClass=""><DataTable label="Por instrumento" searchable={false} empty={null} columns={STAT_COLS('Instrumento')} rows={bySymbol(trades).map((g) => statRow(g.key, g.key, g.stats))} /></Section>
          <Section title="Por estrategia" bodyClass=""><DataTable label="Por estrategia" searchable={false} empty={null} columns={STAT_COLS('Estrategia')} rows={groupStats(trades, (x) => x.setup ?? 'Sin indicar').sort((a, b) => b.stats.net - a.stats.net).map((g) => statRow(g.key, g.key, g.stats))} /></Section>
        </Sheetlike>
      </>}

      {view === 'plan' && <>
        <Sheetlike className="hairline-grid lg:grid-cols-12">
          <Section title="Dentro y fuera del plan" bodyClass="" className="lg:col-span-8">{plan.onPlan.count + plan.offPlan.count ? <DataTable label="Disciplina" searchable={false} empty={null} columns={STAT_COLS('Ejecución')} rows={[statRow('on', 'Según el plan', plan.onPlan), statRow('off', 'Fuera del plan', plan.offPlan)]} /> : <p className="px-4 pb-4 text-sm text-text-2">Aún no hay operaciones cerradas que comparar.</p>}</Section>
          <Section title="Límite de riesgo" className="lg:col-span-4"><RiskForm capital={capital} maxRisk={maxRisk} />{capital && maxRisk ? <p className={`mt-3 text-sm ${plan.oversized.length ? 'text-warn' : 'text-text-2'}`}>{plan.oversized.length ? `${plural(plan.oversized.length, 'operación ha superado', 'operaciones han superado')} el límite de ${money(plan.oversized[0]!.limit, cur)}.` : 'Ninguna operación supera el límite.'}</p> : null}</Section>
          <Section title="Coste de cada error" className="lg:col-span-12">{plan.mistakes.length ? <RankBars bars={plan.mistakes.map((m) => ({ label: `${m.name}, ${plural(m.count, 'vez', 'veces')}`, value: m.net }))} format="moneySigned" currency={cur} /> : <p className="py-1 text-sm text-text-2">No has anotado errores de ejecución. Al registrar una operación puedes marcar qué falló.</p>}</Section>
        </Sheetlike>
        <Sheetlike><Section title="Referencias" note="Tu rendimiento real frente a tu backtest o tu plan" bodyClass=""><DataTable entity="benchmarks" label="Referencias" searchable={false} empty={<Empty title="Sin referencias" action={<NewButton entity="benchmarks" />}>Guarda las métricas de tu backtest o de tu plan para comparar con lo que ocurre de verdad.</Empty>}
          columns={[{ key: 'name', label: 'Referencia' }, { key: 'wr', label: 'Aciertos', format: 'percent' }, { key: 'pf', label: 'Profit factor', format: 'number' }, { key: 'e', label: 'Esperanza', format: 'r' }]}
          rows={benchmarks.length ? [{ id: 'real', title: 'Real', cells: { name: `Real, ${plural(s.count, 'operación', 'operaciones')}`, wr: s.winRate, pf: s.profitFactor, e: s.expectancyR } }, ...benchmarks.map((b) => ({ id: b.id, title: b.name, record: formValues('benchmarks', b, tz), cells: { name: b.name, wr: b.winRate === null ? null : b.winRate / 100, pf: b.profitFactor, e: b.expectancyR } }))] : []} /></Section></Sheetlike>
      </>}
    </Page>
  );
}
