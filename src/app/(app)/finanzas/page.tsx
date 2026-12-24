import Link from 'next/link';
import { ColumnChart, LineChart, RankBars } from '@/components/charts/charts';
import { ScenarioSimulator } from '@/components/finance/scenario';
import { NewButton } from '@/components/records/buttons';
import { DataTable, type TableRow } from '@/components/records/table';
import { formValues } from '@/components/records/values';
import { Empty, Figures, Section, Sheetlike } from '@/components/ui/display';
import { Page, param, viewOf, type Search } from '@/components/ui/page';
import { ACCOUNT_KINDS, HOLDING_KINDS, TRANSACTION_KINDS } from '@/domain/entities';
import { money, percent, plural, round2 } from '@/domain/format';
import { diffDays, formatDay, formatMonth, relativeDay, addMonths, monthOf } from '@/domain/time';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { financeOverview, loadFinance, worthSeries } from '@/server/services/finance';

export const metadata = { title: 'Finanzas' };
const TABS = [{ key: 'resumen', label: 'Resumen' }, { key: 'movimientos', label: 'Movimientos' }, { key: 'inversiones', label: 'Inversiones' }, { key: 'prevision', label: 'Previsión' }];
const ORIGIN: Record<string, string> = { manual: 'Manual', refereeing: 'Arbitraje', trading: 'Trading', business: 'Negocios' };
const SOURCE: Record<string, string> = { refereeing: '/arbitraje', trading: '/trading', business: '/negocios' };

export default async function Finance({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const view = await viewOf(searchParams, TABS);
  const category = await param(searchParams, 'categoria');
  const d = await loadFinance(ctxOf(user));
  const o = financeOverview(d);
  const cur = user.currency;
  const names = new Map(d.accounts.map((a) => [a.id, a.name]));
  const pending = d.receivables.reduce((a, r) => a + r.amount, 0);
  const action = { resumen: 'accounts', movimientos: 'transactions', inversiones: 'holdings', prevision: 'recurring' } as const;

  const txRows: TableRow[] = d.txs.map((x) => ({
    id: x.id, title: x.description ?? x.category, record: formValues('transactions', x, user.timezone),
    ...(x.sourceModule !== 'manual' ? { locked: `Viene de ${ORIGIN[x.sourceModule]}: modifica allí el registro de origen.`, href: `${SOURCE[x.sourceModule]}?abrir=${x.sourceId}` } : {}),
    cells: {
      description: { v: x.description ?? x.category, sub: x.sourceModule !== 'manual' ? `Desde ${ORIGIN[x.sourceModule]}` : undefined }, date: x.date, category: x.category,
      account: x.toAccountId ? `${names.get(x.accountId)} a ${names.get(x.toAccountId)}` : (names.get(x.accountId) ?? null), kind: { v: x.kind, text: TRANSACTION_KINDS[x.kind as keyof typeof TRANSACTION_KINDS] },
      amount: { v: x.kind === 'expense' ? -x.amount : x.amount, text: x.kind === 'expense' || x.kind === 'income' ? money(x.kind === 'expense' ? -x.amount : x.amount, cur, { signed: true }) : money(x.amount, cur), tone: x.kind === 'income' ? 'pos' : undefined },
    },
  }));

  return (
    <Page title="Finanzas" tabs={TABS} view={view} base="/finanzas" actions={<>{view === 'resumen' && <NewButton entity="transactions" variant="secondary" />}<NewButton entity={action[view as keyof typeof action]} /></>}>
      {view === 'resumen' && (!d.accounts.length ? <Sheetlike><Empty title="Empieza con una cuenta" action={<NewButton entity="accounts" />}>Indica su saldo de hoy. A partir de ahí, cada movimiento actualiza tu patrimonio, tu liquidez y la previsión.</Empty></Sheetlike> : <>
        <Sheetlike>
          <Figures items={[
            { label: 'Patrimonio neto', value: money(d.netWorth, cur), note: o.monthAgo === null ? undefined : `${money(d.netWorth - o.monthAgo, cur, { signed: true })} en 30 días` },
            { label: 'Liquidez', value: money(d.liquid, cur), note: 'Bancos, efectivo y ahorro' }, { label: 'Inversiones', value: money(d.invested, cur), href: '/finanzas?vista=inversiones', note: plural(d.holdings.length, 'activo', 'activos') },
            { label: 'Ahorro del mes', value: money(o.month.net, cur, { signed: true }), tone: o.month.net < 0 ? 'neg' : undefined, note: `${money(o.month.income, cur)} menos ${money(o.month.expense, cur)}` }, { label: 'Pendiente de cobro', value: money(pending, cur), note: plural(d.receivables.length, 'cobro previsto', 'cobros previstos') },
          ]} />
        </Sheetlike>
        <Sheetlike className="hairline-grid lg:grid-cols-12">
          <Section title="Evolución del patrimonio" className="lg:col-span-8"><LineChart points={worthSeries(d, `${addMonths(monthOf(d.today), -11)}-01`)} format="money" currency={cur} label="Patrimonio neto" height={230} /></Section>
          <Section title={`Gasto de ${formatMonth(o.month.month).split(' ')[0]}`} href="/finanzas?vista=movimientos" className="lg:col-span-4"><RankBars bars={o.categories.slice(0, 7).map((c) => ({ label: c.category, value: c.amount }))} format="money" currency={cur} /></Section>
          <Section title="Flujo de caja" note="Últimos seis meses" className="lg:col-span-12"><ColumnChart groups={o.flow.map((f) => ({ label: formatMonth(f.month, 'monthShort'), values: [f.income, f.expense] }))} series={['Ingresos', 'Gastos']} format="money" currency={cur} label="Ingresos y gastos por mes" height={190} /></Section>
        </Sheetlike>
        <Sheetlike><Section title="Cuentas" bodyClass=""><DataTable entity="accounts" label="Cuentas" searchable={false} empty={null} columns={[{ key: 'name', label: 'Cuenta' }, { key: 'kind', label: 'Tipo' }, { key: 'from', label: 'Desde', format: 'date', minor: true }, { key: 'balance', label: 'Saldo', format: 'money' }]}
          rows={d.accounts.map((a) => ({ id: a.id, title: a.name, muted: a.archived, record: formValues('accounts', a, user.timezone), cells: { name: { v: a.name, sub: a.archived ? 'Archivada' : undefined }, kind: ACCOUNT_KINDS[a.kind as keyof typeof ACCOUNT_KINDS], from: a.openingDate, balance: { v: a.balance, tone: a.balance < 0 ? 'neg' : undefined } } }))} /></Section></Sheetlike>
      </>)}

      {view === 'movimientos' && <Sheetlike><DataTable key={category} entity="transactions" label="Movimientos" rows={txRows} sort={{ key: 'date', desc: true }}
        empty={<Empty title="Sin movimientos" action={<NewButton entity={d.accounts.length ? 'transactions' : 'accounts'} />}>{d.accounts.length ? 'Apunta un gasto o un ingreso. Los cobros de arbitraje, trading y negocios llegan solos.' : 'Antes necesitas una cuenta a la que asociarlos.'}</Empty>}
        filters={[{ key: 'kind', label: 'Tipo', options: Object.entries(TRANSACTION_KINDS).map(([value, label]) => ({ value, label })) }, { key: 'category', label: 'Categoría', initial: category, options: [...new Set(d.txs.map((x) => x.category))].sort().map((c) => ({ value: c, label: c })) }]}
        columns={[{ key: 'description', label: 'Concepto' }, { key: 'date', label: 'Fecha', format: 'date' }, { key: 'category', label: 'Categoría', minor: true }, { key: 'account', label: 'Cuenta', minor: true }, { key: 'kind', label: 'Tipo', minor: true }, { key: 'amount', label: 'Importe', format: 'money' }]} /></Sheetlike>}

      {view === 'inversiones' && <>
        <Sheetlike><DataTable entity="holdings" label="Inversiones" searchable={d.holdings.length > 8} sort={{ key: 'value', desc: true }}
          empty={<Empty title="Sin inversiones registradas" action={<NewButton entity="holdings" />}>Acciones, fondos, cripto o metales. Tú indicas cantidad y precio; KIRIKI guarda el histórico de cada valoración.</Empty>}
          columns={[{ key: 'name', label: 'Activo' }, { key: 'kind', label: 'Clase', minor: true }, { key: 'qty', label: 'Cantidad', format: 'number', minor: true }, { key: 'price', label: 'Precio', format: 'money', minor: true }, { key: 'date', label: 'Precio del', format: 'date', minor: true }, { key: 'value', label: 'Valor', format: 'money' }, { key: 'gain', label: 'Resultado', format: 'moneySigned' }]}
          rows={d.holdings.map((h) => { const value = round2(h.quantity * h.unitPrice); const gain = h.costTotal ? round2(value - h.costTotal) : null; const old = diffDays(h.priceDate, d.today) > 30; return { id: h.id, title: h.name, record: formValues('holdings', h, user.timezone), cells: { name: { v: h.name, sub: h.symbol ?? undefined }, kind: HOLDING_KINDS[h.kind as keyof typeof HOLDING_KINDS], qty: { v: h.quantity, text: h.quantity.toLocaleString('es-ES', { maximumFractionDigits: 8 }) }, price: h.unitPrice, date: { v: h.priceDate, text: formatDay(h.priceDate), tone: old ? 'warn' : undefined, sub: old ? 'Actualiza el precio' : undefined }, value, gain: { v: gain, sub: gain !== null && h.costTotal ? percent(gain / h.costTotal) : undefined } } }; })} /></Sheetlike>
        <p className="text-xs text-text-3">Los precios los introduces tú: KIRIKI OS todavía no está conectado a fuentes de cotización.</p>
      </>}

      {view === 'prevision' && <>
        <ScenarioSimulator input={{ today: d.today, liquid: d.liquid, months: 12, recurring: d.recurring.map(({ id, name, kind, amount, category: c, active }) => ({ id, name, kind, amount, category: c, active })), receivables: d.receivables, txs: d.txs.filter((x) => x.date >= `${addMonths(monthOf(d.today), -3)}-01`).map(({ id, accountId, toAccountId, date, kind, amount, category: c, description, sourceModule }) => ({ id, accountId, toAccountId, date, kind, amount, category: c, description, sourceModule })) }} />
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Sheetlike><Section title="Fijos mensuales" bodyClass=""><DataTable entity="recurring" label="Fijos mensuales" searchable={false} empty={<Empty title="Sin fijos" action={<NewButton entity="recurring" />}>Nómina, alquiler, seguros: lo que se repite cada mes da forma a la previsión.</Empty>}
            columns={[{ key: 'name', label: 'Concepto' }, { key: 'day', label: 'Día', format: 'number' }, { key: 'amount', label: 'Al mes', format: 'money' }]} rows={d.recurring.map((r) => ({ id: r.id, title: r.name, muted: !r.active, record: formValues('recurring', r, user.timezone), cells: { name: { v: r.name, sub: r.active ? r.category : 'Inactivo' }, day: r.dayOfMonth, amount: { v: r.kind === 'expense' ? -r.amount : r.amount, text: money(r.kind === 'expense' ? -r.amount : r.amount, cur, { signed: true }), tone: r.kind === 'income' ? 'pos' as const : undefined } } }))} /></Section></Sheetlike>
          <div className="space-y-4">
            {o.detected.length > 0 && <Sheetlike><Section title="Parecen gastos fijos" note="Se repiten cada mes"><ul className="divide-y divide-line">{o.detected.map((r) => <li key={r.name} className="flex items-center gap-3 py-2"><span className="min-w-0 flex-1 text-sm">{r.name}<span className="block text-xs text-text-2">{money(r.amount, cur)}, {r.months} meses seguidos</span></span><NewButton entity="recurring" size="sm" variant="secondary" defaults={{ name: r.name, kind: 'expense', amount: r.amount, category: r.category, dayOfMonth: r.dayOfMonth }}>Añadir como fijo</NewButton></li>)}</ul></Section></Sheetlike>}
            <Sheetlike><Section title="Cobros pendientes" note={d.receivables.length ? money(pending, cur) : undefined}>{d.receivables.length ? <ul className="divide-y divide-line">{d.receivables.slice(0, 12).map((r, i) => <li key={i} className="flex gap-3 py-2 text-sm"><Link href={r.module === 'refereeing' ? '/arbitraje?vista=cobros' : '/negocios'} className="min-w-0 flex-1 truncate hover:underline">{r.label}</Link><span className="text-text-2">{relativeDay(r.date, d.today)}</span><span className="num w-20 text-right">{money(r.amount, cur)}</span></li>)}</ul> : <p className="py-2 text-sm text-text-2">No tienes cobros pendientes.</p>}<p className="pt-2 text-xs text-text-3">Sin fecha indicada, un partido se espera cobrar a los 30 días.</p></Section></Sheetlike>
          </div>
        </div>
      </>}
    </Page>
  );
}
