'use client';
import { useMemo, useState } from 'react';
import { runPlan, type ForecastPlan } from '@/domain/finance';
import { money, percent } from '@/domain/format';
import { formatDay, formatMonth, monthEnd } from '@/domain/time';
import { LineChart } from '../charts/charts';
import { parseNumber } from '../records/form';
import { useRecords } from '../records/provider';
import { Button } from '../ui/button';
import { Section, Sheetlike } from '../ui/display';

/** Simulación inmediata: usa el mismo cálculo que el servidor y los agentes. */
export function ScenarioSimulator({ plan }: { plan: ForecastPlan }) {
  const { currency } = useRecords();
  const [income, setIncome] = useState(0);
  const [expense, setExpense] = useState(0);
  const [oneOff, setOneOff] = useState('');
  const [months, setMonths] = useState(6);
  const extra = parseNumber(oneOff) || 0;
  const changed = income !== 0 || expense !== 0 || extra !== 0;
  const base = useMemo(() => runPlan(plan, months), [plan, months]);
  const sim = useMemo(() => runPlan(plan, months, { incomeChange: income / 100, expenseChange: expense / 100, oneOff: extra }), [plan, months, income, expense, extra]);
  const end = sim.months.at(-1)!;
  const diff = end.balance - base.months.at(-1)!.balance;
  const slider = (label: string, v: number, set: (n: number) => void) => (
    <label className="block text-sm"><span className="flex justify-between"><span>{label}</span><span className="num">{percent(v / 100, 0)}</span></span><input type="range" min={-50} max={50} step={5} value={v} onChange={(e) => set(Number(e.target.value))} className="mt-1 h-6 w-full accent-mark" /></label>
  );
  return (
    <Sheetlike className="hairline-grid lg:grid-cols-12">
      <Section title={changed ? 'Liquidez simulada' : 'Liquidez prevista'} className="lg:col-span-8">
        <div className="flex flex-wrap items-baseline gap-x-3"><span className="text-2xl font-[560] tracking-[-0.025em]">{money(end.balance, currency)}</span><span className="text-sm text-text-2">al cierre de {formatMonth(end.month)}{changed && <span className={diff < 0 ? 'text-neg' : 'text-pos'}>, {money(diff, currency, { signed: true })} frente a no cambiar nada</span>}</span></div>
        <p className={`mt-1 text-sm ${sim.lowest.balance < 0 ? 'text-neg' : 'text-text-2'}`}>{sim.lowest.date === plan.today ? <>Tu punto más bajo es el de hoy, {money(sim.lowest.balance, currency)}.</> : <>Punto más bajo: {money(sim.lowest.balance, currency)} el {formatDay(sim.lowest.date, 'medium')}{sim.lowest.balance < 0 ? ', en negativo' : ''}.</>}</p>
        <LineChart points={[{ x: plan.today, y: Math.round((plan.liquid + extra) * 100) / 100 }, ...sim.months.map((m) => ({ x: monthEnd(m.month), y: m.balance }))]} format="money" currency={currency} label="Liquidez prevista" height={210} />
        <p className="mt-1 text-xs text-text-3">{sim.basedOnMonths ? `Estimación: los fijos sin liquidar, los movimientos previstos, los cobros pendientes en su fecha y ${money(sim.variableBase, currency)} al mes de gasto variable, la media de ${sim.basedOnMonths === 1 ? 'el último mes' : `los últimos ${sim.basedOnMonths} meses`}.` : 'Estimación con tus fijos, movimientos previstos y cobros pendientes. Sin un mes completo de movimientos no se puede calcular el gasto variable.'}</p>
      </Section>
      <Section title="Simular un cambio" className="lg:col-span-4">
        <div className="space-y-4 pt-1">
          {slider('Ingresos fijos', income, setIncome)}{slider('Gastos', expense, setExpense)}
          <label className="block text-sm">Ingreso o gasto puntual ahora<input inputMode="decimal" value={oneOff} onChange={(e) => setOneOff(e.target.value)} placeholder="−1200 para un gasto" className="input num mt-1" /></label>
          <label className="block text-sm">Plazo<select value={months} onChange={(e) => setMonths(Number(e.target.value))} className="input mt-1">{[3, 6, 12].map((m) => <option key={m} value={m}>{m} meses</option>)}</select></label>
          <Button disabled={!changed} onClick={() => { setIncome(0); setExpense(0); setOneOff(''); }}>Restablecer</Button>
          <p className="text-xs text-text-3">La simulación no se guarda ni cambia tus datos.</p>
        </div>
      </Section>
    </Sheetlike>
  );
}
