import 'server-only';
import { and, asc, desc, eq } from 'drizzle-orm';
import {
  balanceAt, byCategory, cashFlow, detectRecurring, effectOn, expectedPayment, holdingsValueAt, isLiquid, isRealised, monthFlow, netWorthSeries, occurrences, planForecast, runPlan,
  type Receivable, type Scenario,
} from '@/domain/finance';
import { round2, sum } from '@/domain/format';
import { addDays, addMonths, dayIn, monthOf, monthStart } from '@/domain/time';
import { db, t } from '../db';
import type { Ctx } from './activity';

export async function loadFinance(ctx: Ctx) {
  const today = dayIn(new Date(), ctx.tz);
  const [accounts, txs, holdings, valuations, recurring, matches, won] = await Promise.all([
    db.select().from(t.accounts).where(eq(t.accounts.userId, ctx.userId)).orderBy(asc(t.accounts.name)),
    db.select().from(t.transactions).where(eq(t.transactions.userId, ctx.userId)).orderBy(desc(t.transactions.date), desc(t.transactions.createdAt)),
    db.select().from(t.holdings).where(eq(t.holdings.userId, ctx.userId)).orderBy(asc(t.holdings.name)),
    db.select().from(t.holdingValuations).where(eq(t.holdingValuations.userId, ctx.userId)),
    db.select().from(t.recurring).where(eq(t.recurring.userId, ctx.userId)).orderBy(desc(t.recurring.amount)),
    db.select().from(t.matches).where(eq(t.matches.userId, ctx.userId)),
    db.select().from(t.opportunities).where(and(eq(t.opportunities.userId, ctx.userId), eq(t.opportunities.stage, 'won'))),
  ]);

  // Lo pendiente de cobrar entra en la previsión; al cobrarse pasa a ser un apunte y sale de aquí.
  const receivables: Receivable[] = [
    ...matches.filter((m) => m.status !== 'cancelled' && !m.paidAt && m.fee + m.travelAmount > 0).map((m) => {
      const date = m.paymentDueOn ?? expectedPayment(dayIn(m.startsAt, ctx.tz));
      return { id: m.id, date, amount: round2(m.fee + m.travelAmount), label: `${m.homeTeam} – ${m.awayTeam}`, module: 'refereeing' as const, state: m.status !== 'done' ? 'expected' as const : date < today ? 'overdue' as const : 'due' as const };
    }),
    ...won.filter((o) => !o.paidAt && o.value && o.expectedDate).map((o) => ({
      id: o.id, date: o.expectedDate!, amount: o.value!, label: o.name, module: 'business' as const, state: o.expectedDate! < today ? 'overdue' as const : 'due' as const,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const balances = accounts.map((a) => ({ ...a, balance: balanceAt(a, txs, today) }));
  const liquid = sum(balances.filter(isLiquid).map((a) => a.balance));
  const invested = holdingsValueAt(valuations, today);
  const netWorth = round2(sum(balances.map((a) => a.balance)) + invested);
  // Lo que está apuntado pero no ha ocurrido: previsto por el usuario o con fecha posterior a hoy.
  const planned = txs.filter((x) => !isRealised(x, today)).reverse();
  const opening = new Map(accounts.map((a) => [a.id, a.openingDate]));
  /** Movimientos anteriores al saldo inicial de su cuenta: están en el historial, no en el saldo. */
  const beforeOpening = new Set(txs.filter((x) => isRealised(x, today) && [x.accountId, x.toAccountId].some((id) => id && x.date < (opening.get(id) ?? '') && effectOn(x, id) !== 0)).map((x) => x.id));
  const fixed = occurrences(recurring, txs, today, monthOf(today), 1);
  return { today, accounts: balances, txs, planned, beforeOpening, fixed, holdings, valuations, recurring, receivables, liquid, invested, netWorth };
}
export type FinanceData = Awaited<ReturnType<typeof loadFinance>>;

export function financeOverview(d: FinanceData) {
  const month = monthOf(d.today);
  const flow = cashFlow(d.txs, month, 6, d.today);
  const dayOfMonth = d.today.slice(8);
  const prevMonth = addMonths(month, -1);
  return {
    month: monthFlow(d.txs, month, d.today),
    // Mismo tramo del mes anterior, para comparar periodos iguales.
    previousToDate: monthFlow(d.txs, prevMonth, d.today, `${prevMonth}-${dayOfMonth}`),
    flow,
    categories: byCategory(d.txs, 'expense', monthStart(month), d.today, d.today),
    monthAgo: netWorthSeries(d.accounts, d.txs, d.valuations, addDays(d.today, -30), addDays(d.today, -30))[0]?.y ?? null,
    detected: detectRecurring(d.txs, d.today, d.recurring),
  };
}

export const forecastPlan = (d: FinanceData) => planForecast({ today: d.today, liquid: d.liquid, accounts: d.accounts, recurring: d.recurring, receivables: d.receivables, txs: d.txs });
export const runForecast = (d: FinanceData, months = 6, scenario?: Scenario) => runPlan(forecastPlan(d), months, scenario);
export const worthSeries = (d: FinanceData, from: string, to: string = d.today) => netWorthSeries(d.accounts, d.txs, d.valuations, from, to);
