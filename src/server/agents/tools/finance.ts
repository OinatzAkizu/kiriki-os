import 'server-only';
import { z } from 'zod';
import type { Block } from '@/domain/blocks';
import { ACCOUNT_KINDS, HOLDING_KINDS, TRANSACTION_KINDS } from '@/domain/entities';
import { fold, money, percent, plural, round2 } from '@/domain/format';
import { addMonths, formatDay, formatMonth, isDay, monthEnd, monthOf, monthStart } from '@/domain/time';
import { byCategory, cashFlow, isRealised } from '@/domain/finance';
import { financeOverview, loadFinance, runForecast, worthSeries } from '../../services/finance';
import { tool } from './types';

const day = z.string().refine(isDay, 'Formato AAAA-MM-DD.');

export const financeTools = [
  tool({
    name: 'finance_overview', label: 'Resumen financiero', risk: 'read', agents: ['finance', 'kiriki', 'business'],
    description: 'Patrimonio, liquidez, saldo de cada cuenta, ingresos y gastos del mes, y gasto por categoría. Úsala para cualquier pregunta general sobre dinero.',
    schema: z.strictObject({}),
    async run(ctx) {
      const d = await loadFinance(ctx);
      if (!d.accounts.length && !d.holdings.length) {
        return { summary: 'Sin cuentas registradas', data: 'El usuario no ha registrado ninguna cuenta ni activo.', blocks: [{ type: 'list', title: 'Finanzas', href: '/finanzas', items: [{ text: 'Aún no hay cuentas registradas', detail: 'Añade la primera en Finanzas.' }] }] };
      }
      const o = financeOverview(d);
      const blocks: Block[] = [
        { type: 'metrics', title: 'Situación financiera', href: '/finanzas', items: [
          { label: 'Patrimonio', value: d.netWorth, format: 'money', note: o.monthAgo === null ? undefined : `${money(round2(d.netWorth - o.monthAgo), ctx.currency, { signed: true })} en 30 días` },
          { label: 'Liquidez', value: d.liquid, format: 'money' },
          { label: 'Ingresos del mes', value: o.month.income, format: 'money' },
          { label: 'Gastos del mes', value: o.month.expense, format: 'money', note: `${money(o.previousToDate.expense, ctx.currency)} el mes pasado a estas alturas` },
        ] },
        { type: 'table', title: 'Cuentas', href: '/finanzas', columns: [{ key: 'name', label: 'Cuenta' }, { key: 'kind', label: 'Tipo' }, { key: 'balance', label: 'Saldo', format: 'money' }],
          rows: d.accounts.filter((a) => !a.archived).map((a) => ({ name: a.name, kind: ACCOUNT_KINDS[a.kind as keyof typeof ACCOUNT_KINDS], balance: a.balance })) },
      ];
      if (o.categories.length) blocks.push({ type: 'bars', title: `Gasto por categoría, ${formatMonth(monthOf(d.today))}`, href: '/finanzas', format: 'money', bars: o.categories.slice(0, 8).map((c) => ({ label: c.category, value: c.amount })) });
      return { summary: `Patrimonio ${money(d.netWorth, ctx.currency)}, liquidez ${money(d.liquid, ctx.currency)}`, blocks };
    },
  }),
  tool({
    name: 'list_transactions', label: 'Buscar movimientos', risk: 'read', agents: ['finance'],
    description: 'Movimientos entre dos fechas, con filtro opcional por texto, categoría o tipo. Devuelve el total de lo realizado y hasta 40 apuntes, cada uno marcado como realizado o previsto. Lo previsto aún no ha ocurrido.',
    schema: z.strictObject({
      from: day, to: day,
      kind: z.enum(Object.keys(TRANSACTION_KINDS) as [string, ...string[]]).optional(),
      text: z.string().max(80).optional().describe('Texto a buscar en el concepto o la categoría'),
    }),
    async run(ctx, i) {
      const { txs, today } = await loadFinance(ctx);
      const q = fold(i.text ?? '');
      const found = txs.filter((x) => x.date >= i.from && x.date <= i.to && (!i.kind || x.kind === i.kind) && (!q || fold(`${x.description ?? ''} ${x.category}`).includes(q)));
      const total = (k: string) => round2(found.filter((x) => x.kind === k && isRealised(x, today)).reduce((a, x) => a + x.amount, 0));
      return {
        summary: `${plural(found.length, 'movimiento', 'movimientos')} del ${formatDay(i.from, 'short')} al ${formatDay(i.to, 'short')}`,
        blocks: [
          { type: 'metrics', title: 'Realizado en el periodo', href: '/finanzas?vista=movimientos', items: [{ label: 'Ingresos', value: total('income'), format: 'money' }, { label: 'Gastos', value: total('expense'), format: 'money' }] },
          { type: 'table', title: 'Movimientos', href: '/finanzas?vista=movimientos', columns: [{ key: 'date', label: 'Fecha', format: 'date' }, { key: 'text', label: 'Concepto' }, { key: 'category', label: 'Categoría' }, { key: 'kind', label: 'Tipo' }, { key: 'state', label: 'Estado' }, { key: 'amount', label: 'Importe', format: 'money' }],
            rows: found.slice(0, 40).map((x) => ({ date: x.date, text: x.description ?? x.category, category: x.category, kind: TRANSACTION_KINDS[x.kind as keyof typeof TRANSACTION_KINDS], state: isRealised(x, today) ? 'Realizado' : 'Previsto', amount: x.amount })), more: Math.max(0, found.length - 40) || undefined },
        ],
      };
    },
  }),
  tool({
    name: 'cash_flow', label: 'Flujo de caja', risk: 'read', agents: ['finance', 'kiriki'],
    description: 'Ingresos, gastos y ahorro realizados de cada mes, con la evolución del patrimonio.',
    schema: z.strictObject({ months: z.number().int().min(2).max(24).default(6) }),
    async run(ctx, i) {
      const d = await loadFinance(ctx);
      const month = monthOf(d.today);
      const flow = cashFlow(d.txs, month, i.months, d.today);
      return {
        summary: `Flujo de los últimos ${i.months} meses`,
        blocks: [
          { type: 'table', title: 'Flujo de caja mensual', href: '/finanzas', columns: [{ key: 'm', label: 'Mes' }, { key: 'in', label: 'Ingresos', format: 'money' }, { key: 'out', label: 'Gastos', format: 'money' }, { key: 'net', label: 'Ahorro', format: 'moneySigned' }, { key: 'rate', label: 'Tasa de ahorro', format: 'percent' }],
            rows: flow.map((f) => ({ m: formatMonth(f.month, 'monthShort'), in: f.income, out: f.expense, net: round2(f.income - f.expense), rate: f.income > 0 ? (f.income - f.expense) / f.income : null })) },
          { type: 'line', title: 'Patrimonio', href: '/finanzas', format: 'money', points: worthSeries(d, `${addMonths(month, 1 - i.months)}-01`) },
        ],
      };
    },
  }),
  tool({
    name: 'simulate_forecast', label: 'Previsión y escenarios', risk: 'read', agents: ['finance', 'kiriki', 'business'],
    description: 'Proyecta la liquidez de los próximos meses con los fijos sin liquidar, los movimientos previstos, los cobros pendientes en su fecha y el gasto variable medio. Permite simular cambios. Es una estimación, no un hecho: preséntala como tal.',
    schema: z.strictObject({
      months: z.number().int().min(1).max(24).default(6),
      incomeChangePercent: z.number().min(-100).max(500).default(0).describe('Variación de los ingresos fijos, en %'),
      expenseChangePercent: z.number().min(-100).max(500).default(0).describe('Variación de los gastos, en %'),
      oneOff: z.number().min(-1e9).max(1e9).default(0).describe('Importe puntual hoy: negativo si es un gasto'),
    }),
    async run(ctx, i) {
      const d = await loadFinance(ctx);
      const scenario = { incomeChange: i.incomeChangePercent / 100, expenseChange: i.expenseChangePercent / 100, oneOff: i.oneOff };
      const changed = Object.values(scenario).some((v) => v !== 0);
      const base = runForecast(d, i.months);
      const f = changed ? runForecast(d, i.months, scenario) : base;
      const last = f.months.at(-1)!;
      return {
        summary: `Liquidez estimada en ${formatMonth(last.month)}: ${money(last.balance, ctx.currency)}`,
        blocks: [
          { type: 'metrics', title: changed ? 'Escenario simulado' : 'Previsión', href: '/finanzas?vista=prevision', items: [
            { label: `Liquidez en ${formatMonth(last.month)}`, value: last.balance, format: 'money', note: changed ? `${money(round2(last.balance - base.months.at(-1)!.balance), ctx.currency, { signed: true })} frente al plan actual` : undefined },
            { label: 'Punto más bajo', value: f.lowest.balance, format: 'money', note: formatDay(f.lowest.date, 'short'), tone: f.lowest.balance < 0 ? 'neg' : undefined },
            { label: 'Gasto variable estimado', value: f.variableBase, format: 'money', note: f.basedOnMonths ? `media de ${plural(f.basedOnMonths, 'mes', 'meses')}` : 'sin historial suficiente' },
          ] },
          { type: 'table', title: 'Detalle por mes', href: '/finanzas?vista=prevision', columns: [{ key: 'm', label: 'Mes' }, { key: 'in', label: 'Ingresos previstos', format: 'money' }, { key: 'rec', label: 'Cobros pendientes', format: 'money' }, { key: 'out', label: 'Gastos', format: 'money' }, { key: 'bal', label: 'Liquidez', format: 'money' }],
            rows: f.months.map((m) => ({ m: formatMonth(m.month, 'monthShort'), in: round2(m.fixedIncome + m.plannedIncome), rec: m.receivables, out: round2(m.fixedExpense + m.plannedExpense + m.variableExpense), bal: m.balance })) },
        ],
      };
    },
  }),
  tool({
    name: 'detect_recurring', label: 'Detectar gastos recurrentes', risk: 'read', agents: ['finance'],
    description: 'Fijos mensuales registrados y gastos que se repiten al menos tres meses y aún no están registrados.',
    schema: z.strictObject({}),
    async run(ctx) {
      const d = await loadFinance(ctx);
      const { detected } = financeOverview(d);
      return {
        summary: plural(detected.length, 'gasto recurrente sin registrar', 'gastos recurrentes sin registrar'),
        blocks: [
          { type: 'table', title: 'Recurrentes detectados', href: '/finanzas?vista=prevision', columns: [{ key: 'n', label: 'Concepto' }, { key: 'c', label: 'Categoría' }, { key: 'k', label: 'Meses seguidos', format: 'number' }, { key: 'a', label: 'Importe', format: 'money' }], rows: detected.map((r) => ({ n: r.name, c: r.category, k: r.months, a: r.amount })) },
          { type: 'table', title: 'Fijos registrados', href: '/finanzas?vista=prevision', columns: [{ key: 'n', label: 'Concepto' }, { key: 'k', label: 'Tipo' }, { key: 'a', label: 'Importe', format: 'money' }], rows: d.recurring.filter((r) => r.active).map((r) => ({ n: r.name, k: r.kind === 'income' ? 'Ingreso' : 'Gasto', a: r.amount })) },
        ],
      };
    },
  }),
  tool({
    name: 'holdings', label: 'Inversiones', risk: 'read', agents: ['finance'],
    description: 'Acciones, fondos, criptomonedas y metales con su valor, coste y rentabilidad. Los precios los introduce el usuario: no son cotizaciones en tiempo real.',
    schema: z.strictObject({}),
    async run(ctx) {
      const d = await loadFinance(ctx);
      return {
        summary: `${plural(d.holdings.length, 'activo', 'activos')}, ${money(d.invested, ctx.currency)}`,
        blocks: [{ type: 'table', title: 'Cartera', href: '/finanzas?vista=inversiones', columns: [{ key: 'n', label: 'Activo' }, { key: 'k', label: 'Clase' }, { key: 'v', label: 'Valor', format: 'money' }, { key: 'w', label: 'Peso', format: 'percent' }, { key: 'g', label: 'Ganancia', format: 'moneySigned' }, { key: 'd', label: 'Precio del', format: 'date' }],
          rows: d.holdings.map((h) => { const v = round2(h.quantity * h.unitPrice); return { n: h.name, k: HOLDING_KINDS[h.kind as keyof typeof HOLDING_KINDS], v, w: d.invested ? v / d.invested : null, g: h.costTotal === null ? null : round2(v - h.costTotal), d: h.priceDate }; }) }],
      };
    },
  }),
  tool({
    name: 'month_comparison', label: 'Comparar meses', risk: 'read', agents: ['finance'],
    description: 'Compara el gasto por categoría de un mes con el anterior.',
    schema: z.strictObject({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).describe('AAAA-MM') }),
    async run(ctx, i) {
      const { txs, today } = await loadFinance(ctx);
      const prev = addMonths(i.month, -1);
      const of = (m: string) => new Map(byCategory(txs, 'expense', monthStart(m), monthEnd(m), today).map((c) => [c.category, c.amount]));
      const [a, b] = [of(i.month), of(prev)];
      const rows = [...new Set([...a.keys(), ...b.keys()])].map((c) => ({ c, now: a.get(c) ?? 0, before: b.get(c) ?? 0, diff: round2((a.get(c) ?? 0) - (b.get(c) ?? 0)) })).sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
      const t1 = rows.reduce((s, r) => s + r.now, 0); const t0 = rows.reduce((s, r) => s + r.before, 0);
      return {
        summary: `Gasto de ${formatMonth(i.month)}: ${money(t1, ctx.currency)}${t0 ? ` (${percent((t1 - t0) / t0)} frente a ${formatMonth(prev)})` : ''}`,
        blocks: [{ type: 'table', title: `${formatMonth(i.month)} frente a ${formatMonth(prev)}`, href: '/finanzas', columns: [{ key: 'c', label: 'Categoría' }, { key: 'now', label: formatMonth(i.month, 'monthShort'), format: 'money' }, { key: 'before', label: formatMonth(prev, 'monthShort'), format: 'money' }, { key: 'diff', label: 'Diferencia', format: 'moneySigned' }], rows }],
      };
    },
  }),
];
