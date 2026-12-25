import { fold, round2, sum } from './format';
import { addDays, addMonths, dayRange, diffDays, monthEnd, monthOf, monthStart, type Day } from './time';

export interface AccountLike { id: string; name: string; kind: string; openingBalance: number; openingDate: Day; archived: boolean }
export interface TransactionLike {
  id: string; accountId: string; toAccountId: string | null; date: Day; kind: string; amount: number;
  category: string; description: string | null; sourceModule: string;
  /** posted: realizado · planned: previsto, no mueve el saldo hasta que se confirma. */
  status: string;
  recurringId: string | null;
  extraordinary: boolean;
}
export interface ValuationLike { holdingId: string; date: Day; quantity: number; unitPrice: number }
export interface RecurringLike { id: string; name: string; kind: string; amount: number; category: string; active: boolean; dayOfMonth: number; startDate: Day; endDate: Day | null }

/** Ha ocurrido de verdad en esa fecha. Lo previsto y lo que tiene fecha posterior no cuenta. */
export const isRealised = (t: Pick<TransactionLike, 'status' | 'date'>, on: Day): boolean => t.status === 'posted' && t.date <= on;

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

/**
 * El saldo inicial ya incluye todo lo ocurrido antes de su fecha: un movimiento anterior
 * queda en el historial, pero no se vuelve a sumar.
 */
export const countsInBalance = (t: TransactionLike, a: Pick<AccountLike, 'openingDate'>, on: Day): boolean => isRealised(t, on) && t.date >= a.openingDate;

export function balanceAt(a: AccountLike, txs: readonly TransactionLike[], on: Day): number {
  if (a.openingDate > on) return 0;
  return round2(txs.reduce((acc, t) => (countsInBalance(t, a, on) ? acc + effectOn(t, a.id) : acc), a.openingBalance));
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

export interface Flow { income: number; expense: number; invested: number; net: number }
export interface MonthFlow extends Flow { month: string }

/** Lo realizado entre dos fechas. `today` es obligatorio para que nada previsto se cuele como hecho. */
export function flowBetween(txs: readonly TransactionLike[], from: Day, to: Day, today: Day): Flow {
  const scope = txs.filter((t) => isRealised(t, today) && t.date >= from && t.date <= to);
  const total = (kind: string) => sum(scope.filter((t) => t.kind === kind).map((t) => t.amount));
  const income = total('income');
  const expense = total('expense');
  return { income, expense, invested: round2(total('investment') - total('divestment')), net: round2(income - expense) };
}
export const monthFlow = (txs: readonly TransactionLike[], month: string, today: Day, until: Day = monthEnd(month)): MonthFlow => ({ month, ...flowBetween(txs, monthStart(month), until, today) });

export const cashFlow = (txs: readonly TransactionLike[], lastMonth: string, months: number, today: Day): MonthFlow[] =>
  Array.from({ length: months }, (_, i) => monthFlow(txs, addMonths(lastMonth, i - months + 1), today));

export function byCategory(txs: readonly TransactionLike[], kind: string, from: Day, to: Day, today: Day): { category: string; amount: number }[] {
  const m = new Map<string, number>();
  for (const t of txs) if (t.kind === kind && isRealised(t, today) && t.date >= from && t.date <= to) m.set(t.category, round2((m.get(t.category) ?? 0) + t.amount));
  return [...m].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}

export interface DetectedRecurring { name: string; category: string; amount: number; months: number; lastDate: Day; dayOfMonth: number }

/** Mismo concepto, importe parecido (±15 %) y presente en al menos 3 meses consecutivos recientes. */
export function detectRecurring(txs: readonly TransactionLike[], today: Day, known: readonly RecurringLike[]): DetectedRecurring[] {
  const groups = new Map<string, TransactionLike[]>();
  for (const t of txs) {
    if (t.kind !== 'expense' || t.sourceModule !== 'manual' || !t.description || t.recurringId || t.extraordinary || !isRealised(t, today)) continue;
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

export const dueDate = (dayOfMonth: number, month: string): Day => `${month}-${String(Math.min(dayOfMonth, Number(monthEnd(month).slice(8)))).padStart(2, '0')}`;

export interface Occurrence { recurringId: string; name: string; kind: string; amount: number; date: Day; state: 'settled' | 'planned' | 'overdue' | 'due' }

/**
 * Vencimientos de los fijos entre dos meses. Uno se da por liquidado solo si hay un movimiento enlazado a ese fijo;
 * el enlace se asigna al vencimiento más cercano, porque el alquiler del día 1 puede pagarse el 30 anterior.
 */
export function occurrences(recurring: readonly RecurringLike[], txs: readonly TransactionLike[], today: Day, fromMonth: string, months: number): Occurrence[] {
  const out: Occurrence[] = [];
  for (const r of recurring) {
    if (!r.active) continue;
    const settled = new Map<Day, 'settled' | 'planned'>();
    for (const t of txs) {
      if (t.recurringId !== r.id) continue;
      const month = monthOf(t.date);
      const near = [-1, 0, 1].map((n) => dueDate(r.dayOfMonth, addMonths(month, n)))
        .sort((a, b) => Math.abs(diffDays(a, t.date)) - Math.abs(diffDays(b, t.date)))[0]!;
      if (isRealised(t, today)) settled.set(near, 'settled');
      else if (!settled.has(near)) settled.set(near, 'planned');
    }
    for (let i = 0; i < months; i += 1) {
      const date = dueDate(r.dayOfMonth, addMonths(fromMonth, i));
      if (date < r.startDate || (r.endDate && date > r.endDate)) continue;
      out.push({ recurringId: r.id, name: r.name, kind: r.kind, amount: r.amount, date, state: settled.get(date) ?? (date < today ? 'overdue' : 'due') });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export interface Receivable {
  id: string; amount: number; label: string; module: 'refereeing' | 'business';
  /** Fecha prevista de cobro, aunque ya haya pasado. */
  date: Day;
  /** expected: aún no se ha ganado (partido por arbitrar) · due: ganado y en plazo · overdue: fuera de plazo */
  state: 'expected' | 'due' | 'overdue';
}

export interface ForecastInput {
  today: Day;
  liquid: number;
  /** Cuentas de las que sale la liquidez. Un traspaso entre ellas no la cambia. */
  accounts: readonly { id: string; kind: string }[];
  recurring: readonly RecurringLike[];
  receivables: readonly Receivable[];
  txs: readonly TransactionLike[];
}
export interface Scenario { incomeChange: number; expenseChange: number; oneOff: number }

export interface PlanItem { date: Day; amount: number; label: string; source: 'recurring' | 'planned' | 'receivable'; overdue: boolean }
/** Todo lo que hace falta para prever, sin el historial: se puede enviar al navegador para simular. */
export interface ForecastPlan { today: Day; liquid: number; items: PlanItem[]; variableBase: number; basedOnMonths: number }

export interface ForecastMonth {
  month: string; fixedIncome: number; plannedIncome: number; receivables: number; fixedExpense: number; plannedExpense: number; variableExpense: number; net: number; balance: number;
}
export interface Forecast { months: ForecastMonth[]; variableBase: number; basedOnMonths: number; lowest: { date: Day; balance: number } }

export const MAX_FORECAST_MONTHS = 24;

/** Gasto que se repite sin ser fijo: ni enlazado, ni extraordinario, ni resultado de trading. */
function variableSpend(input: ForecastInput, month: string): number {
  const expenses = input.txs.filter((t) => t.kind === 'expense' && t.sourceModule !== 'trading' && !t.extraordinary && !t.recurringId && isRealised(t, input.today) && monthOf(t.date) === month);
  // Un fijo pagado sin enlazar no debe contar dos veces: se descarta un apunte por fijo con la misma categoría e importe.
  for (const r of input.recurring) {
    if (!r.active || r.kind !== 'expense' || input.txs.some((t) => t.recurringId === r.id && monthOf(t.date) === month)) continue;
    const i = expenses.findIndex((t) => fold(t.description ?? '') === fold(r.name) || (t.category === r.category && Math.abs(t.amount - r.amount) <= r.amount * 0.01));
    if (i >= 0) expenses.splice(i, 1);
  }
  return sum(expenses.map((t) => t.amount));
}

/**
 * Reúne lo que falta por ocurrir, cada cosa en su fecha: fijos sin liquidar, movimientos previstos y cobros pendientes.
 * Lo atrasado se espera hoy. Nada de lo ya realizado resta de lo pendiente salvo el movimiento enlazado a ese fijo.
 */
export function planForecast(input: ForecastInput): ForecastPlan {
  const { today, txs } = input;
  const current = monthOf(today);
  const liquid = new Set(input.accounts.filter(isLiquid).map((a) => a.id));
  const at = (date: Day) => ({ date: date < today ? today : date, overdue: date < today });
  const items: PlanItem[] = [
    ...occurrences(input.recurring, txs, today, current, MAX_FORECAST_MONTHS).filter((o) => o.state === 'due' || o.state === 'overdue')
      .map((o) => ({ ...at(o.date), amount: o.kind === 'income' ? o.amount : -o.amount, label: o.name, source: 'recurring' as const })),
    ...txs.filter((t) => !isRealised(t, today)).map((t) => ({
      ...at(t.date), amount: round2(sum([...liquid].map((id) => effectOn(t, id)))), label: t.description || t.category, source: 'planned' as const,
    })).filter((i) => i.amount !== 0),
    ...input.receivables.map((r) => ({ ...at(r.date), amount: r.amount, label: r.label, source: 'receivable' as const })),
  ];
  const past = [1, 2, 3].map((n) => addMonths(current, -n)).filter((m) => txs.some((t) => isRealised(t, today) && monthOf(t.date) === m));
  return {
    today, liquid: input.liquid, items: items.sort((a, b) => a.date.localeCompare(b.date)),
    variableBase: past.length ? round2(sum(past.map((m) => variableSpend(input, m))) / past.length) : 0, basedOnMonths: past.length,
  };
}

/** Recorre el plan día a día: así se ve si el saldo toca fondo a mitad de mes, y no solo cómo cierra. */
export function runPlan(plan: ForecastPlan, count: number, scenario: Scenario = { incomeChange: 0, expenseChange: 0, oneOff: 0 }): Forecast {
  const current = monthOf(plan.today);
  const inFactor = 1 + scenario.incomeChange;
  const outFactor = 1 + scenario.expenseChange;
  const value = (i: PlanItem) => round2(i.source === 'recurring' ? i.amount * (i.amount > 0 ? inFactor : outFactor) : i.amount);
  let balance = round2(plan.liquid + scenario.oneOff);
  let lowest = { date: plan.today, balance };
  const months: ForecastMonth[] = [];
  for (let n = 0; n < Math.min(count, MAX_FORECAST_MONTHS); n += 1) {
    const month = addMonths(current, n);
    const end = monthEnd(month);
    const items = plan.items.filter((i) => monthOf(i.date) === month);
    const total = (source: PlanItem['source'], sign: 1 | -1) => sum(items.filter((i) => i.source === source && Math.sign(i.amount) === sign).map((i) => Math.abs(value(i))));
    const length = Number(end.slice(8));
    const daily = (plan.variableBase * outFactor) / length;
    const start = n === 0 ? addDays(plan.today, 1) : monthStart(month);
    const left = n === 0 ? diffDays(plan.today, end) : length;
    const opening = balance;
    // En el mismo día se resta antes de sumar: es el caso prudente.
    for (const day of n === 0 ? [plan.today, ...(left ? dayRange(start, end) : [])] : dayRange(start, end)) {
      const due = items.filter((i) => i.date === day).map(value);
      const spent = round2(daily * (n === 0 ? diffDays(plan.today, day) : Number(day.slice(8))));
      const before = sum(items.filter((i) => i.date < day).map(value));
      const low = round2(opening + before + sum(due.filter((v) => v < 0)) - spent);
      if (low < lowest.balance) lowest = { date: day, balance: low };
    }
    const m = {
      month, fixedIncome: total('recurring', 1), plannedIncome: total('planned', 1), receivables: total('receivable', 1),
      fixedExpense: total('recurring', -1), plannedExpense: total('planned', -1), variableExpense: round2(daily * left),
    };
    const net = round2(m.fixedIncome + m.plannedIncome + m.receivables - m.fixedExpense - m.plannedExpense - m.variableExpense);
    balance = round2(balance + net);
    months.push({ ...m, net, balance });
  }
  return { months, variableBase: plan.variableBase, basedOnMonths: plan.basedOnMonths, lowest };
}

export const forecast = (input: ForecastInput, months: number, scenario?: Scenario): Forecast => runPlan(planForecast(input), months, scenario);

/** Plazo habitual de cobro cuando no se indica fecha. */
export const DEFAULT_PAYMENT_DAYS = 30;
export const expectedPayment = (on: Day): Day => addDays(on, DEFAULT_PAYMENT_DAYS);
