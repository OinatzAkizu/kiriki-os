import { fold, round2, sum } from './format';
import { addDays, addMonths, dayRange, diffDays, monthEnd, monthOf, monthStart, type Day } from './time';

export interface AccountLike { id: string; name: string; kind: string; openingBalance: number; openingDate: Day; archived: boolean }
export interface TransactionLike {
  id: string; accountId: string; toAccountId: string | null; date: Day; kind: string; amount: number;
  category: string; description: string | null; sourceModule: string;
}
export interface ValuationLike { holdingId: string; date: Day; quantity: number; unitPrice: number }
export interface RecurringLike { id: string; name: string; kind: string; amount: number; category: string; active: boolean }

/** Cuentas cuyo saldo se puede usar de inmediato. */
const LIQUID = new Set(['cash', 'bank', 'savings']);
export const isLiquid = (a: { kind: string }): boolean => LIQUID.has(a.kind);

/** Efecto de un apunte sobre una cuenta concreta. */
export function effectOn(t: TransactionLike, accountId: string): number {
  let v = 0;
  if (t.accountId === accountId) v += t.kind === 'income' || t.kind === 'divestment' ? t.amount : -t.amount;
  if (t.kind === 'transfer' && t.toAccountId === accountId) v += t.amount;
  return v;
}

export function balanceAt(a: AccountLike, txs: readonly TransactionLike[], on: Day): number {
  if (a.openingDate > on) return 0;
  return round2(txs.reduce((acc, t) => (t.date <= on ? acc + effectOn(t, a.id) : acc), a.openingBalance));
}

/** Última valoración conocida de cada activo en una fecha. */
export function holdingsValueAt(valuations: readonly ValuationLike[], on: Day): number {
  const last = new Map<string, ValuationLike>();
  for (const v of valuations) {
    if (v.date > on) continue;
    const prev = last.get(v.holdingId);
    if (!prev || prev.date < v.date) last.set(v.holdingId, v);
  }
  return sum([...last.values()].map((v) => v.quantity * v.unitPrice));
}

export function netWorthSeries(
  accounts: readonly AccountLike[], txs: readonly TransactionLike[], valuations: readonly ValuationLike[], from: Day, to: Day,
): { x: Day; y: number }[] {
  const first = [...accounts.map((a) => a.openingDate), ...valuations.map((v) => v.date)].sort()[0];
  if (!first) return [];
  const start = first > from ? first : from;
  if (start > to) return [];
  const span = diffDays(start, to);
  const step = span > 200 ? 7 : span > 100 ? 3 : 1;
  const days = dayRange(start, to).filter((_, i) => (span - i) % step === 0);
  return days.map((d) => ({
    x: d,
    y: round2(sum(accounts.map((a) => balanceAt(a, txs, d))) + holdingsValueAt(valuations, d)),
  }));
}

export interface MonthFlow { month: string; income: number; expense: number; invested: number; net: number }

export function monthFlow(txs: readonly TransactionLike[], month: string, until?: Day): MonthFlow {
  const inMonth = txs.filter((t) => monthOf(t.date) === month && (!until || t.date <= until));
  const total = (kind: string) => sum(inMonth.filter((t) => t.kind === kind).map((t) => t.amount));
  const income = total('income');
  const expense = total('expense');
  return { month, income, expense, invested: round2(total('investment') - total('divestment')), net: round2(income - expense) };
}

export const cashFlow = (txs: readonly TransactionLike[], lastMonth: string, months: number): MonthFlow[] =>
  Array.from({ length: months }, (_, i) => monthFlow(txs, addMonths(lastMonth, i - months + 1)));

export function byCategory(txs: readonly TransactionLike[], kind: string, month: string): { category: string; amount: number }[] {
  const m = new Map<string, number>();
  for (const t of txs) if (t.kind === kind && monthOf(t.date) === month) m.set(t.category, round2((m.get(t.category) ?? 0) + t.amount));
  return [...m].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}

export interface DetectedRecurring { name: string; category: string; amount: number; months: number; lastDate: Day; dayOfMonth: number }

/** Mismo concepto, importe parecido (±15 %) y presente en al menos 3 meses consecutivos recientes. */
export function detectRecurring(txs: readonly TransactionLike[], today: Day, known: readonly RecurringLike[]): DetectedRecurring[] {
  const groups = new Map<string, TransactionLike[]>();
  for (const t of txs) {
    if (t.kind !== 'expense' || t.sourceModule !== 'manual' || !t.description) continue;
    const k = fold(t.description).replace(/\d+/g, '').trim();
    if (!k) continue;
    const g = groups.get(k);
    if (g) g.push(t);
    else groups.set(k, [t]);
  }
  const knownNames = new Set(known.map((r) => fold(r.name)));
  const out: DetectedRecurring[] = [];
  for (const g of groups.values()) {
    g.sort((a, b) => b.date.localeCompare(a.date));
    const last = g[0]!;
    if (knownNames.has(fold(last.description!)) || diffDays(last.date, today) > 45) continue;
    const months = new Set(g.filter((t) => Math.abs(t.amount - last.amount) <= last.amount * 0.15).map((t) => monthOf(t.date)));
    let run = 0;
    for (let m = monthOf(last.date); months.has(m); m = addMonths(m, -1)) run += 1;
    if (run >= 3 && months.size === g.length) {
      out.push({ name: last.description!, category: last.category, amount: last.amount, months: run, lastDate: last.date, dayOfMonth: Number(last.date.slice(8)) });
    }
  }
  return out.sort((a, b) => b.amount - a.amount);
}

export interface Receivable { date: Day; amount: number; label: string; module: 'refereeing' | 'business' }

export interface ForecastInput {
  today: Day;
  liquid: number;
  recurring: readonly RecurringLike[];
  receivables: readonly Receivable[];
  txs: readonly TransactionLike[];
  months: number;
}
export interface Scenario { incomeChange: number; expenseChange: number; oneOff: number }
export interface ForecastMonth {
  month: string; fixedIncome: number; receivables: number; fixedExpense: number; variableExpense: number; net: number; balance: number;
}
export interface Forecast { months: ForecastMonth[]; variableBase: number; basedOnMonths: number }

/**
 * Gasto variable = media de los últimos meses completos (máx. 3) menos los fijos.
 * El mes en curso solo suma lo que queda por ocurrir.
 */
export function forecast(input: ForecastInput, scenario: Scenario = { incomeChange: 0, expenseChange: 0, oneOff: 0 }): Forecast {
  const { today, txs } = input;
  const current = monthOf(today);
  const active = input.recurring.filter((r) => r.active);
  const fixedIn = sum(active.filter((r) => r.kind === 'income').map((r) => r.amount));
  const fixedOut = sum(active.filter((r) => r.kind === 'expense').map((r) => r.amount));

  const past = [1, 2, 3].map((n) => addMonths(current, -n)).filter((m) => txs.some((t) => monthOf(t.date) === m));
  // El resultado de trading no es un gasto corriente: no se proyecta.
  const spend = past.map((m) => sum(txs.filter((t) => t.kind === 'expense' && t.sourceModule !== 'trading' && monthOf(t.date) === m).map((t) => t.amount)));
  const variableBase = past.length ? Math.max(0, round2(sum(spend) / past.length - fixedOut)) : 0;

  const done = monthFlow(txs, current, today);
  const inFactor = 1 + scenario.incomeChange;
  const outFactor = 1 + scenario.expenseChange;
  let balance = round2(input.liquid + scenario.oneOff);
  const months: ForecastMonth[] = [];
  for (let i = 0; i < input.months; i += 1) {
    const month = addMonths(current, i);
    const due = input.receivables.filter((r) => (i === 0 ? r.date <= monthEnd(month) : monthOf(r.date) === month));
    const receivables = sum(due.map((r) => r.amount));
    let fixedIncome = fixedIn;
    let fixedExpense = fixedOut;
    let variableExpense = variableBase;
    if (i === 0) {
      const left = (diffDays(today, monthEnd(month))) / Number(monthEnd(month).slice(8));
      const paidIn = sum(txs.filter((t) => t.kind === 'income' && t.sourceModule === 'manual' && t.date >= monthStart(month) && t.date <= today).map((t) => t.amount));
      fixedIncome = Math.max(0, round2(fixedIn - paidIn));
      fixedExpense = Math.max(0, round2(fixedOut - done.expense));
      variableExpense = round2(variableBase * left);
    }
    fixedIncome = round2(fixedIncome * inFactor);
    fixedExpense = round2(fixedExpense * outFactor);
    variableExpense = round2(variableExpense * outFactor);
    const net = round2(fixedIncome + receivables - fixedExpense - variableExpense);
    balance = round2(balance + net);
    months.push({ month, fixedIncome, receivables, fixedExpense, variableExpense, net, balance });
  }
  return { months, variableBase, basedOnMonths: past.length };
}

/** Plazo habitual de cobro cuando no se indica fecha. */
export const DEFAULT_PAYMENT_DAYS = 30;
export const expectedPayment = (on: Day, today: Day): Day => {
  const d = addDays(on, DEFAULT_PAYMENT_DAYS);
  return d < today ? today : d;
};
