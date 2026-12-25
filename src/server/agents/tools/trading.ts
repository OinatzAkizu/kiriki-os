import 'server-only';
import { z } from 'zod';
import type { Block } from '@/domain/blocks';
import { CAPITAL_KINDS } from '@/domain/entities';
import { money, number, percent, plural, round2 } from '@/domain/format';
import { dayIn, formatDay, formatMonth, isDay } from '@/domain/time';
import { byPeriod, bySymbol, computeStats, equityCurve, reviewPlan, type TradingStats } from '@/domain/trading';
import { loadTrading } from '../../services/trading';
import { tool, type ToolOutput } from './types';

const day = z.string().refine(isDay, 'Formato AAAA-MM-DD.').optional();
const range = { from: day, to: day };
const inRange = <T extends { closedAt: Date | null; openedAt: Date }>(xs: T[], tz: string, i: { from?: string; to?: string }) =>
  xs.filter((x) => { const d = dayIn(x.closedAt ?? x.openedAt, tz); return (!i.from || d >= i.from) && (!i.to || d <= i.to); });
const none = (): ToolOutput => ({ summary: 'Sin operaciones', data: 'No hay operaciones cerradas en ese periodo.', blocks: [{ type: 'list', title: 'Trading', href: '/trading', items: [{ text: 'No hay operaciones cerradas en este periodo' }] }] });
const row = (key: string, s: TradingStats) => ({ key, n: s.count, net: s.net, r: s.withRisk ? s.totalR : null, wr: s.winRate, pf: s.profitFactor });
const COLUMNS = (first: string) => [
  { key: 'key', label: first }, { key: 'n', label: 'Op.', format: 'number' as const }, { key: 'net', label: 'Neto', format: 'moneySigned' as const },
  { key: 'r', label: 'R', format: 'r' as const }, { key: 'wr', label: 'Win rate', format: 'percent' as const }, { key: 'pf', label: 'Profit factor', format: 'number' as const },
];

export const tradingTools = [
  tool({
    name: 'trading_stats', label: 'Estadísticas de trading', risk: 'read', agents: ['trading', 'kiriki'],
    description: 'Resultado neto, R, win rate, profit factor, esperanza y drawdown de las operaciones cerradas. Sin fechas usa todo el historial.',
    schema: z.strictObject({ ...range, symbol: z.string().max(20).optional() }),
    async run(ctx, i) {
      const { trades, capital } = await loadTrading(ctx);
      const scope = inRange(trades, ctx.tz, i).filter((x) => !i.symbol || x.symbol === i.symbol.toUpperCase());
      const s = computeStats(scope);
      if (!s.count) return none();
      return {
        summary: `${plural(s.count, 'operación', 'operaciones')}, ${money(s.net, ctx.currency, { signed: true })}`,
        blocks: [
          { type: 'metrics', title: 'Rendimiento', href: '/trading', items: [
            { label: 'Resultado neto', value: s.net, format: 'moneySigned', tone: s.net > 0 ? 'pos' : s.net < 0 ? 'neg' : undefined, note: capital && capital.own > 0 ? `${percent(s.net / capital.own)} del capital propio aportado` : undefined },
            { label: 'Resultado en R', value: s.withRisk ? s.totalR : null, format: 'r', note: s.withRisk < s.count ? `${s.withRisk} de ${s.count} con riesgo anotado` : undefined },
            { label: 'Win rate', value: s.winRate, format: 'percent', note: `${s.wins} ganadas, ${s.losses} perdidas` },
            { label: 'Profit factor', value: s.profitFactor, format: 'number', note: s.profitFactor === null ? 'sin pérdidas en el periodo' : undefined },
            { label: 'Esperanza', value: s.expectancyR, format: 'r', note: `${money(s.expectancy ?? 0, ctx.currency, { signed: true })} por operación` },
            { label: 'Drawdown máximo', value: s.maxDrawdown, format: 'money' },
          ] },
          { type: 'line', title: 'Resultado acumulado', href: '/trading', format: 'money', points: equityCurve(scope, ctx.tz) },
        ],
      };
    },
  }),
  tool({
    name: 'compare_periods', label: 'Comparar semanas o meses', risk: 'read', agents: ['trading', 'kiriki'],
    description: 'Compara las últimas semanas o meses de trading entre sí.',
    schema: z.strictObject({ grain: z.enum(['week', 'month']).default('month'), count: z.number().int().min(2).max(24).default(6) }),
    async run(ctx, i) {
      const groups = byPeriod((await loadTrading(ctx)).trades, i.grain, ctx.tz).slice(-i.count);
      if (!groups.length) return none();
      const label = (k: string) => (i.grain === 'month' ? formatMonth(k, 'monthShort') : `Sem. ${formatDay(k, 'short')}`);
      return {
        summary: `${plural(groups.length, 'periodo comparado', 'periodos comparados')}`,
        blocks: [
          { type: 'table', title: i.grain === 'month' ? 'Por mes' : 'Por semana', href: '/trading?vista=analisis', columns: COLUMNS(i.grain === 'month' ? 'Mes' : 'Semana'), rows: groups.map((g) => row(label(g.key), g.stats)) },
          { type: 'bars', title: 'Resultado neto', href: '/trading?vista=analisis', format: 'moneySigned', bars: groups.map((g) => ({ label: label(g.key), value: g.stats.net })) },
        ],
      };
    },
  }),
  tool({
    name: 'trading_by_instrument', label: 'Rendimiento por instrumento', risk: 'read', agents: ['trading'],
    description: 'Resultados separados por instrumento.',
    schema: z.strictObject(range),
    async run(ctx, i) {
      const groups = bySymbol(inRange((await loadTrading(ctx)).trades, ctx.tz, i));
      if (!groups.length) return none();
      return { summary: plural(groups.length, 'instrumento', 'instrumentos'), blocks: [{ type: 'table', title: 'Por instrumento', href: '/trading?vista=analisis', columns: COLUMNS('Instrumento'), rows: groups.map((g) => row(g.key, g.stats)) }] };
    },
  }),
  tool({
    name: 'plan_review', label: 'Errores y desviaciones del plan', risk: 'read', agents: ['trading', 'kiriki'],
    description: 'Compara operaciones dentro y fuera del plan, cuantifica cada error de ejecución y señala las operaciones que superaron el límite de riesgo vigente cuando se abrieron.',
    schema: z.strictObject(range),
    async run(ctx, i) {
      const { trades } = await loadTrading(ctx);
      const scope = inRange(trades, ctx.tz, i);
      const p = reviewPlan(scope);
      if (!p.onPlan.count && !p.offPlan.count) return none();
      const blocks: Block[] = [{ type: 'table', title: 'Disciplina', href: '/trading?vista=plan', columns: COLUMNS('Ejecución'), rows: [row('Según el plan', p.onPlan), row('Fuera del plan', p.offPlan)] }];
      if (p.mistakes.length) blocks.push({ type: 'table', title: 'Coste de cada error', href: '/trading?vista=plan', columns: [{ key: 'n', label: 'Error' }, { key: 'c', label: 'Veces', format: 'number' }, { key: 'net', label: 'Neto', format: 'moneySigned' }], rows: p.mistakes.map((m) => ({ n: m.name, c: m.count, net: m.net })) });
      blocks.push({ type: 'list', title: 'Control de riesgo', href: '/trading?vista=plan', items: [
        ...(p.checked ? [{ text: p.oversized.length ? `${plural(p.oversized.length, 'operación superó', 'operaciones superaron')} su límite de riesgo` : 'Ninguna operación superó su límite de riesgo', detail: `${plural(p.checked, 'operación comprobada', 'operaciones comprobadas')} con el límite vigente al abrirla`, tone: p.oversized.length ? 'neg' as const : 'pos' as const }] : []),
        ...p.oversized.slice(0, 5).map((o) => ({ text: o.symbol, detail: `Riesgo de ${money(o.risk, ctx.currency)} con un límite de ${money(o.limit, ctx.currency)}`, tone: 'neg' as const, href: `/trading?vista=diario&abrir=${o.id}` })),
        ...(p.unknown ? [{ text: `${plural(p.unknown, 'operación', 'operaciones')} sin comprobar`, detail: 'Falta el riesgo asumido o el límite que había ese día.' }] : []),
      ] });
      return { summary: `${plural(p.offPlan.count, 'operación', 'operaciones')} fuera del plan, ${money(p.offPlan.net, ctx.currency, { signed: true })}`, blocks };
    },
  }),
  tool({
    name: 'trading_capital', label: 'Capital de trading', risk: 'read', agents: ['trading'],
    description: 'Capital propio aportado, retiradas, bonos y resultados por separado, y límite de riesgo para la próxima operación.',
    schema: z.strictObject({}),
    async run(ctx) {
      const { capital: c, rule, next, movements } = await loadTrading(ctx);
      if (!c) return { summary: 'Sin capital registrado', data: 'El usuario no ha registrado su capital de trading.', blocks: [{ type: 'list', title: 'Capital', href: '/trading?vista=plan', items: [{ text: 'No hay capital registrado', detail: 'Añádelo en Trading, Plan y riesgo.' }] }] };
      return {
        summary: `Capital de ${money(c.equity, ctx.currency)} sin bonos`,
        blocks: [
          { type: 'metrics', title: 'Capital', href: '/trading?vista=plan', items: [
            { label: 'Propio aportado', value: c.own, format: 'money', note: c.withdrawals ? `${money(c.withdrawals, ctx.currency)} retirados` : undefined },
            { label: 'Resultado operativo', value: c.results, format: 'moneySigned' }, { label: 'Capital sin bonos', value: c.equity, format: 'money' },
            { label: 'Bonos', value: c.bonus, format: 'money', note: 'No cuentan para el límite' },
            { label: 'Límite por operación', value: next.riskLimitAtOpen, format: 'money', note: rule ? `${number(rule.maxRiskPercent)} % vigente` : 'sin regla de riesgo' },
          ] },
          { type: 'table', title: 'Movimientos de capital', href: '/trading?vista=plan', columns: [{ key: 'd', label: 'Fecha', format: 'date' }, { key: 'k', label: 'Tipo' }, { key: 'a', label: 'Importe', format: 'money' }], rows: movements.slice(0, 12).map((m) => ({ d: dayIn(m.at, ctx.tz), k: CAPITAL_KINDS[m.kind as keyof typeof CAPITAL_KINDS], a: m.amount })) },
        ],
      };
    },
  }),
  tool({
    name: 'compare_benchmarks', label: 'Comparar con referencias', risk: 'read', agents: ['trading'],
    description: 'Compara el rendimiento real con las referencias que ha guardado el usuario (backtest, plan…).',
    schema: z.strictObject(range),
    async run(ctx, i) {
      const { trades, benchmarks } = await loadTrading(ctx);
      const s = computeStats(inRange(trades, ctx.tz, i));
      if (!benchmarks.length) return { summary: 'Sin referencias guardadas', data: 'El usuario no ha guardado referencias con las que comparar.', blocks: [{ type: 'list', title: 'Referencias', href: '/trading?vista=plan', items: [{ text: 'No hay referencias guardadas', detail: 'Añádelas en Trading, Plan y riesgo.' }] }] };
      return {
        summary: `Comparado con ${plural(benchmarks.length, 'referencia', 'referencias')}`,
        blocks: [{ type: 'table', title: 'Real frente a referencias', href: '/trading?vista=plan', columns: [{ key: 'n', label: '' }, { key: 'wr', label: 'Win rate', format: 'percent' }, { key: 'pf', label: 'Profit factor', format: 'number' }, { key: 'e', label: 'Esperanza', format: 'r' }],
          rows: [{ n: `Real (${s.count} op.)`, wr: s.winRate, pf: s.profitFactor, e: s.expectancyR }, ...benchmarks.map((b) => ({ n: b.name, wr: b.winRate === null ? null : b.winRate / 100, pf: b.profitFactor, e: b.expectancyR }))] }],
      };
    },
  }),
  tool({
    name: 'list_trades', label: 'Buscar operaciones', risk: 'read', agents: ['trading'],
    description: 'Operaciones del diario con su resultado, errores y notas. Hasta 30, de la más reciente a la más antigua.',
    schema: z.strictObject({ ...range, symbol: z.string().max(20).optional(), onlyOffPlan: z.boolean().default(false) }),
    async run(ctx, i) {
      const found = inRange((await loadTrading(ctx)).trades, ctx.tz, i).filter((x) => (!i.symbol || x.symbol === i.symbol.toUpperCase()) && (!i.onlyOffPlan || !x.followedPlan));
      return {
        summary: plural(found.length, 'operación', 'operaciones'),
        data: found.slice(0, 30).map((x) => ({ id: x.id, symbol: x.symbol, direction: x.direction, opened: x.openedAt, closed: x.closedAt, net: x.pnl === null ? null : round2(x.pnl - x.fees), risk: x.riskAmount, capitalAtOpen: x.capitalAtOpen, riskLimitAtOpen: x.riskLimitAtOpen, setup: x.setup, followedPlan: x.followedPlan, mistakes: x.mistakes, notes: x.notes })),
        blocks: [{ type: 'table', title: 'Operaciones', href: '/trading?vista=diario', columns: [{ key: 'd', label: 'Fecha', format: 'date' }, { key: 's', label: 'Instrumento' }, { key: 'net', label: 'Neto', format: 'moneySigned' }, { key: 'r', label: 'R', format: 'r' }, { key: 'm', label: 'Errores' }],
          rows: found.slice(0, 30).map((x) => ({ d: dayIn(x.openedAt, ctx.tz), s: x.symbol, net: x.pnl === null ? null : round2(x.pnl - x.fees), r: x.pnl === null || !x.riskAmount ? null : (x.pnl - x.fees) / x.riskAmount, m: x.mistakes.join(', ') || null })), more: Math.max(0, found.length - 30) || undefined }],
      };
    },
  }),
];
