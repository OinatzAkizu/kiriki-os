import { describe, expect, it } from 'vitest';
import { balanceAt, byCategory, flowBetween, forecast, isRealised, netWorthSeries, occurrences, planForecast, runPlan, type ForecastInput } from '@/domain/finance';
import { receivable, recurring, tx } from '../support/like';

const today = '2026-03-15';
const bank = { id: 'a', kind: 'bank' };
const input = (p: Partial<ForecastInput>): ForecastInput => ({ today, liquid: 1000, accounts: [bank], recurring: [], receivables: [], txs: [], ...p });
const salary = recurring({ id: 'nomina', name: 'Nómina', kind: 'income', amount: 1800, dayOfMonth: 28 });
const rent = recurring({ id: 'alquiler', name: 'Alquiler', kind: 'expense', amount: 700, dayOfMonth: 20 });

describe('previsión: lo recurrente solo se liquida con su propio movimiento', () => {
  it('un ingreso extraordinario no resta de la nómina que falta por cobrar', () => {
    const f = forecast(input({ recurring: [salary], txs: [tx({ kind: 'income', amount: 1800, category: 'Regalo', extraordinary: true })] }), 1);
    expect(f.months[0]).toMatchObject({ fixedIncome: 1800, balance: 2800 });
  });
  it('tampoco si no está marcado como extraordinario pero nadie lo ha enlazado', () => {
    expect(forecast(input({ recurring: [salary], txs: [tx({ kind: 'income', amount: 2500, category: 'Venta' })] }), 1).months[0]!.fixedIncome).toBe(1800);
  });
  it('un gasto extraordinario no marca como pagado el alquiler, aunque coincida el importe', () => {
    const txs = [tx({ amount: 700, category: 'Vivienda', description: 'Avería', extraordinary: true })];
    expect(occurrences([rent], txs, today, '2026-03', 1)).toMatchObject([{ state: 'due' }]);
    expect(forecast(input({ recurring: [rent], txs }), 1).months[0]).toMatchObject({ fixedExpense: 700, balance: 300 });
  });
  it('el movimiento enlazado sí lo liquida, una sola vez y sin afectar al mes siguiente', () => {
    const f = forecast(input({ recurring: [rent], txs: [tx({ amount: 715, recurringId: 'alquiler', date: '2026-03-14' })] }), 2);
    expect(f.months.map((m) => m.fixedExpense)).toEqual([0, 700]);
  });
  it('un pago adelantado se asigna al vencimiento más cercano', () => {
    const first = recurring({ id: 'r', dayOfMonth: 1 });
    const paid = [tx({ recurringId: 'r', date: '2026-02-27' }), tx({ recurringId: 'r', date: '2026-03-30' })];
    expect(occurrences([first], paid, '2026-03-31', '2026-03', 2).map((o) => o.state)).toEqual(['settled', 'settled']);
  });
  it('un fijo no se espera antes de empezar ni después de acabar', () => {
    const r = recurring({ dayOfMonth: 31, startDate: '2026-04-15', endDate: '2026-06-01' });
    expect(occurrences([r], [], today, '2026-03', 6).map((o) => o.date)).toEqual(['2026-04-30', '2026-05-31']);
  });
});

describe('realizado y previsto', () => {
  const planned = tx({ kind: 'income', amount: 300, status: 'planned', date: '2026-03-10' });
  const future = tx({ kind: 'expense', amount: 90, status: 'posted', date: '2026-04-02' });
  it('lo previsto y lo que tiene fecha futura no cuenta en saldo, flujo ni categorías', () => {
    expect([isRealised(planned, today), isRealised(future, today)]).toEqual([false, false]);
    expect(balanceAt({ id: 'a', name: '', kind: 'bank', openingBalance: 100, openingDate: '2026-01-01', archived: false }, [planned, future], today)).toBe(100);
    expect(flowBetween([planned, future], '2026-03-01', '2026-04-30', today)).toMatchObject({ income: 0, expense: 0 });
    expect(byCategory([future], 'expense', '2026-03-01', '2026-04-30', today)).toEqual([]);
  });
  it('en la previsión entra cada uno en su fecha, y lo atrasado hoy', () => {
    const plan = planForecast(input({ txs: [planned, future] }));
    expect(plan.items).toMatchObject([{ date: today, amount: 300, overdue: true }, { date: '2026-04-02', amount: -90, overdue: false }]);
    expect(runPlan(plan, 2).months.map((m) => m.balance)).toEqual([1300, 1210]);
  });
  it('un fijo con su movimiento ya previsto no se espera dos veces', () => {
    const f = forecast(input({ recurring: [rent], txs: [tx({ amount: 720, recurringId: 'alquiler', status: 'planned', date: '2026-03-20' })] }), 1);
    expect(f.months[0]).toMatchObject({ fixedExpense: 0, plannedExpense: 720, balance: 280 });
  });
  it('un traspaso previsto entre cuentas líquidas no cambia la liquidez, y a la inversión sí', () => {
    const accounts = [bank, { id: 'b', kind: 'savings' }, { id: 'c', kind: 'broker' }];
    const move = (to: string) => forecast(input({ accounts, txs: [tx({ kind: 'transfer', amount: 200, toAccountId: to, status: 'planned', date: '2026-03-20' })] }), 1).months[0]!.balance;
    expect([move('b'), move('c')]).toEqual([1000, 800]);
  });
});

describe('saldo inicial', () => {
  const account = { id: 'a', name: 'A', kind: 'bank', openingBalance: 500, openingDate: '2026-03-01', archived: false };
  it('un movimiento anterior a su fecha no se vuelve a sumar; uno del mismo día, sí', () => {
    const txs = [tx({ amount: 40, date: '2026-02-20' }), tx({ amount: 30, date: '2026-03-01' })];
    expect(balanceAt(account, txs, today)).toBe(470);
    expect(netWorthSeries([account], txs, [], '2026-02-01', today)[0]).toEqual({ x: '2026-03-01', y: 470 });
  });
  it('un traspaso solo cuenta en la cuenta que ya estaba abierta', () => {
    const old = { ...account, id: 'b', openingBalance: 100, openingDate: '2026-01-01' };
    const txs = [tx({ kind: 'transfer', amount: 40, toAccountId: 'b', date: '2026-02-20' })];
    expect([balanceAt(account, txs, today), balanceAt(old, txs, today)]).toEqual([500, 140]);
  });
});

describe('fechas de cobro y vencimiento', () => {
  it('un cobro entra en el mes en que se espera, no antes', () => {
    const f = forecast(input({ receivables: [receivable({ date: '2026-04-10' }), receivable({ date: '2026-02-01', amount: 25, state: 'overdue' })] }), 2);
    expect(f.months.map((m) => m.receivables)).toEqual([25, 60]);
  });
  it('avisa del punto más bajo aunque el mes cierre en positivo', () => {
    const f = forecast(input({ liquid: 500, recurring: [rent, salary] }), 1);
    expect(f.months[0]!.balance).toBe(1600);
    expect(f.lowest).toEqual({ date: '2026-03-20', balance: -200 });
  });
  it('el gasto variable excluye fijos enlazados y extraordinarios', () => {
    const feb = (p: object) => tx({ date: '2026-02-10', ...p });
    const plan = planForecast(input({ recurring: [rent], txs: [feb({ amount: 700, recurringId: 'alquiler' }), feb({ amount: 2000, extraordinary: true }), feb({ amount: 280 })] }));
    expect([plan.variableBase, plan.basedOnMonths]).toEqual([280, 1]);
  });
  it('el escenario cambia lo recurrente, no lo ya comprometido', () => {
    const base = input({ recurring: [salary, rent], receivables: [receivable({ date: '2026-03-25' })] });
    expect(forecast(base, 1, { incomeChange: -1, expenseChange: 0, oneOff: -100 }).months[0]).toMatchObject({ fixedIncome: 0, receivables: 60, balance: 260 });
  });
});
