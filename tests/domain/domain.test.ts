import { describe, expect, it } from 'vitest';
import { findConflicts, type AgendaItem } from '@/domain/agenda';
import { balanceAt, detectRecurring, forecast, monthFlow, netWorthSeries, type TransactionLike } from '@/domain/finance';
import { money, rMultiple } from '@/domain/format';
import { progressOf } from '@/domain/goals';
import { describeSchedule, toCron } from '@/domain/schedule';
import { addMonths, dayIn, isDay, timeIn, weekStart, zonedToDate } from '@/domain/time';
import { byPeriod, computeStats, reviewPlan, type TradeLike } from '@/domain/trading';
import { entitySchema } from '@/domain/entities';

const TZ = 'Europe/Madrid';
const tx = (p: Partial<TransactionLike>): TransactionLike => ({ id: 'x', accountId: 'a', toAccountId: null, date: '2026-03-10', kind: 'expense', amount: 10, category: 'Otros', description: null, sourceModule: 'manual', ...p });
const acc = { id: 'a', name: 'A', kind: 'bank', openingBalance: 100, openingDate: '2026-01-01', archived: false };

describe('fechas', () => {
  it('respeta los cambios de hora', () => {
    expect(zonedToDate('2026-03-28T10:00', TZ).toISOString()).toBe('2026-03-28T09:00:00.000Z');
    expect(zonedToDate('2026-03-29T10:00', TZ).toISOString()).toBe('2026-03-29T08:00:00.000Z');
    expect(zonedToDate('2026-10-25T10:00', TZ).toISOString()).toBe('2026-10-25T09:00:00.000Z');
    const d = zonedToDate('2026-07-31T23:30', TZ);
    expect([dayIn(d, TZ), timeIn(d, TZ), dayIn(d, 'Asia/Tokyo')]).toEqual(['2026-07-31', '23:30', '2026-08-01']);
  });
  it('valida días y calcula semanas y meses', () => {
    expect([isDay('2026-02-29'), isDay('2028-02-29')]).toEqual([false, true]);
    expect(weekStart('2026-03-01')).toBe('2026-02-23');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });
});

describe('finanzas', () => {
  const other = { ...acc, id: 'b', openingBalance: 0 };
  it('un traspaso mueve dinero sin ser ingreso ni gasto', () => {
    const txs = [tx({ kind: 'transfer', amount: 40, toAccountId: 'b' })];
    expect([balanceAt(acc, txs, '2026-03-31'), balanceAt(other, txs, '2026-03-31')]).toEqual([60, 40]);
    expect(monthFlow(txs, '2026-03')).toMatchObject({ income: 0, expense: 0, net: 0 });
  });
  it('comprar una inversión no cambia el patrimonio', () => {
    const s = netWorthSeries([acc], [tx({ kind: 'investment', amount: 50 })], [{ holdingId: 'h', date: '2026-03-10', quantity: 1, unitPrice: 50 }], '2026-03-09', '2026-03-10');
    expect(s.map((p) => p.y)).toEqual([100, 100]);
  });
  it('detecta gastos que se repiten e ignora los ya registrados', () => {
    const txs = ['2026-01-05', '2026-02-05', '2026-03-05'].map((date) => tx({ date, amount: 12.99, description: 'Música' }));
    expect(detectRecurring(txs, '2026-03-20', [])).toMatchObject([{ name: 'Música', months: 3 }]);
    expect(detectRecurring(txs, '2026-03-20', [{ id: '1', name: 'música', kind: 'expense', amount: 12.99, category: 'x', active: true }])).toEqual([]);
  });
  it('la previsión suma cobros pendientes y aplica escenarios', () => {
    const base = { today: '2026-03-31', liquid: 1000, recurring: [{ id: 'r', name: 'n', kind: 'income', amount: 500, category: 'x', active: true }, { id: 's', name: 'a', kind: 'expense', amount: 200, category: 'x', active: true }], receivables: [{ date: '2026-04-10', amount: 60, label: 'p', module: 'refereeing' as const }], txs: [], months: 2 };
    expect(forecast(base).months[1]).toMatchObject({ month: '2026-04', net: 360 });
    expect(forecast(base, { incomeChange: -1, expenseChange: 0, oneOff: -100 }).months[1]).toMatchObject({ net: -140 });
  });
});

describe('trading', () => {
  const trade = (p: Partial<TradeLike>): TradeLike => ({ id: 'x', symbol: 'NAS100', direction: 'long', openedAt: new Date('2026-03-02T10:00Z'), closedAt: new Date('2026-03-02T11:00Z'), riskAmount: 50, pnl: 100, fees: 0, setup: null, followedPlan: true, mistakes: [], ...p });
  it('calcula en neto y no inventa R sin riesgo', () => {
    const s = computeStats([trade({ fees: 10 }), trade({ pnl: -50, closedAt: new Date('2026-03-03T11:00Z') }), trade({ pnl: 30, riskAmount: null, closedAt: new Date('2026-03-04T11:00Z') }), trade({ closedAt: null, pnl: null })]);
    expect(s).toMatchObject({ count: 3, net: 70, withRisk: 2, maxDrawdown: 50 });
    expect(s.totalR).toBeCloseTo(0.8);
    expect(s.profitFactor).toBeCloseTo(2.4);
  });
  it('sin pérdidas no hay profit factor; sin operaciones no hay win rate', () => {
    expect(computeStats([trade({})]).profitFactor).toBeNull();
    expect(computeStats([]).winRate).toBeNull();
  });
  it('agrupa por la semana local y revisa el riesgo', () => {
    expect(byPeriod([trade({ closedAt: new Date('2026-03-01T23:30Z') })], 'week', TZ)[0]!.key).toBe('2026-03-02');
    expect(reviewPlan([trade({ riskAmount: 120 })], 10_000, 1).oversized).toMatchObject([{ risk: 120, limit: 100 }]);
  });
});

it('evalúa el ritmo de un objetivo, también si hay que bajar', () => {
  const g = { startValue: 0, target: 100, startDate: '2026-01-01', dueDate: '2026-12-31' };
  expect(progressOf(g, 20, '2026-07-02').pace).toBe('behind');
  expect(progressOf(g, 100, '2026-07-02').pace).toBe('done');
  expect(progressOf({ ...g, startValue: 90, target: 80 }, 85, '2026-07-02').ratio).toBe(0.5);
});

it('detecta solapamientos y no encadenados', () => {
  const ev = (id: string, a: string, b: string): AgendaItem => ({ id, source: 'event', title: id, day: '2026-03-02', startsAt: new Date(a), endsAt: new Date(b), href: '' });
  expect(findConflicts([ev('a', '2026-03-02T10:00Z', '2026-03-02T11:00Z'), ev('b', '2026-03-02T11:00Z', '2026-03-02T12:00Z')])).toEqual([]);
  expect(findConflicts([ev('a', '2026-03-02T10:00Z', '2026-03-02T11:01Z'), ev('b', '2026-03-02T11:00Z', '2026-03-02T12:00Z')])).toHaveLength(1);
});

it('programa los domingos a las 21:00', () => {
  const s = { frequency: 'weekly', weekday: 7, monthDay: null, time: '21:00' };
  expect([toCron(s), describeSchedule(s)]).toEqual(['0 21 * * 0', 'Cada domingo a las 21:00']);
});

it('da formato español', () => {
  expect(money(-1234.5).replace(/\s/g, ' ')).toBe('−1.234,50 €');
  expect(rMultiple(1.234)).toBe('+1,23 R');
});

it('rechaza campos desconocidos, como el propietario', () => {
  expect(entitySchema('tasks', 'create').safeParse({ title: 'x', userId: 'otro' }).success).toBe(false);
});
