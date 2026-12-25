import { describe, expect, it } from 'vitest';
import { byPeriod, capitalAt, reviewPlan, ruleAt, snapshotAt } from '@/domain/trading';
import { trade } from '../support/like';

const at = (d: string) => new Date(`${d}T09:00:00Z`);
const movements = [
  { at: at('2026-01-01'), kind: 'opening', amount: 1000 }, { at: at('2026-02-01'), kind: 'bonus', amount: 500 },
  { at: at('2026-03-01'), kind: 'deposit', amount: 9000 }, { at: at('2026-04-01'), kind: 'withdrawal', amount: 2000 },
];
const rules = [{ since: at('2026-01-01'), maxRiskPercent: 2 }, { since: at('2026-03-15'), maxRiskPercent: 1 }];

describe('capital de trading', () => {
  it('separa aportaciones, retiradas, bonos y resultado de las operaciones', () => {
    const trades = [trade({ closedAt: at('2026-01-10'), pnl: 100, fees: 10 }), trade({ closedAt: at('2025-12-01'), pnl: 777 }), trade({ closedAt: null, pnl: null })];
    expect(capitalAt(movements, trades, at('2026-05-01'))).toEqual({ own: 8000, deposits: 10_000, withdrawals: 2000, bonus: 500, results: 90, equity: 8090, total: 8590 });
    expect(capitalAt(movements, trades, at('2025-12-31'))).toBeNull();
  });
  it('un bono no amplía el límite de riesgo', () => {
    expect(snapshotAt(movements, rules, [], at('2026-02-15'))).toEqual({ capitalAtOpen: 1000, riskLimitAtOpen: 20 });
  });
  it('la fotografía usa el capital y la regla de ese día', () => {
    expect(ruleAt(rules, at('2026-03-14'))!.maxRiskPercent).toBe(2);
    expect(snapshotAt(movements, rules, [], at('2026-03-10'))).toEqual({ capitalAtOpen: 10_000, riskLimitAtOpen: 200 });
    expect(snapshotAt(movements, rules, [], at('2026-03-20'))).toEqual({ capitalAtOpen: 10_000, riskLimitAtOpen: 100 });
  });
  it('sin historial no se inventa un límite', () => {
    expect(snapshotAt([], rules, [], at('2026-03-20'))).toEqual({ capitalAtOpen: null, riskLimitAtOpen: null });
  });
});

it('cada operación se juzga con su límite, nunca con el de hoy', () => {
  const r = reviewPlan([
    trade({ id: 'pequeña', riskAmount: 50, capitalAtOpen: 1000, riskLimitAtOpen: 20 }), trade({ id: 'grande', riskAmount: 150, capitalAtOpen: 10_000, riskLimitAtOpen: 200 }),
    trade({ id: 'sin dato', riskAmount: 900 }),
  ]);
  expect(r.oversized).toEqual([{ id: 'pequeña', symbol: 'NAS100', risk: 50, limit: 20 }]);
  expect([r.checked, r.unknown]).toEqual([2, 1]);
});

it('las semanas sin operaciones aparecen vacías en el eje', () => {
  const g = byPeriod([trade({ closedAt: at('2026-03-03') }), trade({ closedAt: at('2026-03-24') })], 'week', 'Europe/Madrid', '2026-04-01');
  expect(g.map((x) => [x.key, x.stats.count])).toEqual([['2026-03-02', 1], ['2026-03-09', 0], ['2026-03-16', 0], ['2026-03-23', 1], ['2026-03-30', 0]]);
});
