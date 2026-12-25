import type { Conflict } from './agenda';
import type { EntityKey } from './entities';
import { money, percent, plural } from './format';
import type { ModuleKey } from './modules';
import { formatDay, relativeDay, type Day } from './time';

export interface Insight {
  /** Identifica el aviso para poder descartarlo; cambia si cambia la situación. */
  key: string;
  severity: 'critical' | 'warning' | 'info' | 'opportunity';
  module: ModuleKey;
  title: string;
  /** Con qué datos se ha llegado a esta conclusión. */
  detail: string;
  href: string;
  action: string;
  /** Espera una respuesta tuya: va a la bandeja, no a los avisos. */
  decision?: boolean;
  /** Lo que se puede resolver sin salir de la pantalla. */
  acts?: InsightAct[];
  /** No se puede descartar: hay algo detenido esperando. */
  locked?: boolean;
}
export type InsightAct =
  | { kind: 'patch'; label: string; entity: EntityKey; id: string; values: Record<string, unknown>; done: string }
  | { kind: 'create'; label: string; entity: EntityKey; defaults: Record<string, unknown> };

export interface InsightInput {
  today: Day;
  currency: string;
  failedAutomations: { id: string; name: string; error: string | null; at: string }[];
  overdueTasks: { id: string; title: string; dueDate: Day }[];
  conflicts: Conflict[];
  expense: { month: number; average: number; months: number; monthKey: string };
  spikes: { category: string; amount: number; average: number }[];
  /** Punto más bajo de la liquidez prevista. */
  lowest: { date: Day; balance: number };
  staleHoldings: { id: string; name: string; priceDate: Day }[];
  detectedRecurring: { name: string; category: string; amount: number; months: number; dayOfMonth: number }[];
  oversizedTrades: { id: string; symbol: string; risk: number; limit: number; day: Day }[];
  offPlan: { count: number; total: number; net: number };
  goals: { id: string; title: string; pace: string; ratio: number; elapsed: number | null }[];
  overdueActions: { id: string; name: string; action: string; date: Day }[];
}

const ORDER = { critical: 0, warning: 1, opportunity: 2, info: 3 } as const;

/** Reglas explícitas sobre los datos del usuario. Sin IA y sin suposiciones. */
export function buildInsights(d: InsightInput): Insight[] {
  const out: Insight[] = [];
  const m = (v: number) => money(v, d.currency);

  if (d.lowest.balance < 0) out.push({
    key: `negative-${d.lowest.date.slice(0, 7)}`, severity: 'critical', module: 'finance', href: '/finanzas?vista=prevision', action: 'Ver previsión',
    title: 'La previsión deja tu liquidez en negativo', detail: `Con lo que está previsto y tu gasto medio, llegarías a ${m(d.lowest.balance)} el ${formatDay(d.lowest.date, 'short')}.`,
  });
  for (const c of d.conflicts.slice(0, 3)) out.push({
    key: `conflict-${c.a.id}-${c.b.id}`, severity: 'warning', module: 'calendar', href: `/calendario?dia=${c.a.day}`, action: 'Ver día',
    title: `Se solapan dos compromisos ${relativeDay(c.a.day, d.today)}`, detail: `${c.a.title} (${c.a.time}) y ${c.b.title} (${c.b.time}).`,
  });
  for (const a of d.failedAutomations) out.push({
    key: `automation-${a.id}-${a.at}`, severity: 'warning', module: 'automations', href: '/automatizaciones', action: 'Ver error',
    title: `Ha fallado la automatización «${a.name}»`, detail: a.error ?? 'Sin detalle del error.',
  });
  if (d.overdueTasks.length) {
    const first = d.overdueTasks[0]!;
    out.push({
      key: `overdue-${d.overdueTasks.map((x) => x.id.slice(0, 8)).join('')}`, severity: 'warning', module: 'projects', href: '/proyectos?vista=tareas', action: 'Ver tareas',
      title: `${plural(d.overdueTasks.length, 'tarea fuera de plazo', 'tareas fuera de plazo')}`,
      detail: `La más antigua es «${first.title}», del ${formatDay(first.dueDate, 'short')}.`,
    });
  }
  if (d.expense.months >= 2 && d.expense.average > 0 && d.expense.month > d.expense.average * 1.15) out.push({
    key: `expense-${d.expense.monthKey}`, severity: 'warning', module: 'finance', href: '/finanzas', action: 'Ver gastos',
    title: `Este mes ya superas tu gasto habitual en un ${percent(d.expense.month / d.expense.average - 1, 0)}`,
    detail: `${m(d.expense.month)} frente a una media de ${m(d.expense.average)} en los últimos ${d.expense.months} meses.`,
  });
  for (const s of d.spikes.slice(0, 2)) out.push({
    key: `spike-${d.expense.monthKey}-${s.category}`, severity: 'info', module: 'finance', href: `/finanzas?vista=movimientos&categoria=${encodeURIComponent(s.category)}`, action: 'Ver movimientos',
    title: `${s.category}: gasto por encima de lo normal`, detail: `${m(s.amount)} este mes; tu media es de ${m(s.average)}.`,
  });
  for (const o of d.oversizedTrades.slice(0, 2)) out.push({
    key: `risk-${o.id}`, severity: 'warning', module: 'trading', href: `/trading?abrir=${o.id}`, action: 'Ver operación',
    title: `Riesgo excesivo en ${o.symbol}`, detail: `Arriesgaste ${m(o.risk)} el ${formatDay(o.day, 'short')}; tu límite ese día era ${m(o.limit)}.`,
  });
  if (d.offPlan.count >= 2 && d.offPlan.net < 0) out.push({
    key: `offplan-${d.offPlan.count}`, severity: 'warning', module: 'trading', href: '/trading?vista=plan', action: 'Ver desviaciones',
    title: `Operar fuera del plan te ha costado ${m(-d.offPlan.net)}`, detail: `${d.offPlan.count} de tus ${d.offPlan.total} operaciones de los últimos 30 días.`,
  });
  for (const a of d.overdueActions.slice(0, 2)) out.push({
    key: `action-${a.id}-${a.date}`, severity: 'opportunity', module: 'business', href: `/negocios?abrir=${a.id}`, action: 'Abrir',
    title: `${a.name}: hay un paso pendiente`, detail: `«${a.action}», previsto para ${formatDay(a.date, 'short')}.`,
  });
  for (const g of d.goals.filter((x) => x.pace === 'behind' || x.pace === 'overdue').slice(0, 3)) out.push({
    key: `goal-${g.id}-${g.pace}-${Math.floor((g.elapsed ?? 0) * 10)}`, severity: 'info', module: 'goals', href: `/objetivos?abrir=${g.id}`, action: 'Ver objetivo',
    title: g.pace === 'overdue' ? `Venció el plazo de «${g.title}»` : `«${g.title}» va por detrás`,
    detail: g.pace === 'overdue' ? `Se quedó en el ${percent(g.ratio, 0)}.` : `Llevas el ${percent(g.ratio, 0)} y ha pasado el ${percent(g.elapsed ?? 0, 0)} del plazo.`,
  });
  for (const r of d.detectedRecurring.slice(0, 1)) out.push({
    key: `recurring-${r.name}`, severity: 'opportunity', module: 'finance', href: '/finanzas?vista=prevision', action: 'Ver fijos',
    title: `«${r.name}» se repite cada mes`, detail: `${m(r.amount)} durante ${r.months} meses seguidos. Si lo añades como fijo, la previsión será más precisa.`,
    acts: [{ kind: 'create', label: 'Añadir como fijo', entity: 'recurring', defaults: { name: r.name, kind: 'expense', amount: r.amount, category: r.category, dayOfMonth: r.dayOfMonth } }],
  });
  if (d.staleHoldings.length) out.push({
    key: `stale-${d.staleHoldings.map((x) => x.id.slice(0, 8)).join('')}-${d.today.slice(0, 7)}`, severity: 'info', module: 'finance', href: '/finanzas?vista=inversiones', action: 'Actualizar precios',
    title: `${plural(d.staleHoldings.length, 'activo con el precio desactualizado', 'activos con el precio desactualizado')}`, detail: `${d.staleHoldings.map((x) => x.name).slice(0, 3).join(', ')}: más de 30 días sin actualizar.`,
  });
  return sortInsights(out);
}

export const sortInsights = (xs: Insight[]): Insight[] => [...xs].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);

export interface DecisionInput {
  today: Day;
  currency: string;
  approvals: { id: string; label: string; agent: string }[];
  unverifiedMemories: number;
  /** Movimientos previstos cuya fecha ya llegó. */
  planned: { id: string; label: string; kind: string; amount: number; date: Day }[];
  /** Fijos vencidos sin movimiento enlazado, con el posible movimiento que lo pagó. */
  fixed: { id: string; name: string; kind: string; amount: number; category: string; date: Day; match?: { id: string; label: string; date: Day } }[];
  receivables: { id: string; label: string; amount: number; date: Day; module: 'refereeing' | 'business' }[];
  matches: { id: string; name: string; day: Day }[];
}

/** Preguntas que solo tú puedes contestar. KIRIKI nunca da por hecho lo que no consta. */
export function buildDecisions(d: DecisionInput): Insight[] {
  const m = (v: number) => money(v, d.currency);
  const out: Insight[] = [
    ...d.approvals.map((a): Insight => ({
      key: `approval-${a.id}`, severity: 'critical', module: 'agents', href: '/bandeja', action: 'Revisar', decision: true, locked: true,
      title: `${a.agent} espera tu permiso`, detail: `${a.label}. Está detenido hasta que decidas.`,
    })),
    ...d.planned.map((p): Insight => ({
      key: `planned-${p.id}-${p.date}`, severity: 'warning', module: 'finance', href: `/finanzas?vista=movimientos&abrir=${p.id}`, action: 'Cambiar', decision: true,
      title: `¿Se ha hecho ya «${p.label}»?`, detail: `${p.kind === 'income' ? 'Ingreso' : p.kind === 'expense' ? 'Gasto' : 'Movimiento'} de ${m(p.amount)} previsto para ${p.date === d.today ? 'hoy' : `el ${formatDay(p.date, 'short')}`}. Hasta que lo confirmes no cuenta en tu saldo.`,
      acts: [{ kind: 'patch', label: 'Confirmar', entity: 'transactions', id: p.id, values: { status: 'posted' }, done: 'Movimiento confirmado.' }],
    })),
    ...d.fixed.map((f): Insight => ({
      key: `fixed-${f.id}-${f.date}`, severity: 'warning', module: 'finance', href: '/finanzas?vista=prevision', action: 'Ver fijos', decision: true,
      title: `«${f.name}» no consta ${f.kind === 'income' ? 'cobrado' : 'pagado'} este mes`,
      detail: f.match ? `Vencía el ${formatDay(f.date, 'short')}. «${f.match.label}», del ${formatDay(f.match.date, 'short')}, tiene el mismo importe.` : `Vencía el ${formatDay(f.date, 'short')}, ${m(f.amount)}.`,
      acts: [
        ...(f.match ? [{ kind: 'patch' as const, label: 'Es ese movimiento', entity: 'transactions' as const, id: f.match.id, values: { recurringId: f.id }, done: 'Movimiento enlazado con el fijo.' }] : []),
        { kind: 'create', label: f.kind === 'income' ? 'Registrar cobro' : 'Registrar pago', entity: 'transactions', defaults: { kind: f.kind, amount: f.amount, category: f.category, description: f.name, recurringId: f.id, date: f.date } },
      ],
    })),
    ...d.receivables.map((r): Insight => ({
      key: `receivable-${r.id}-${r.date}`, severity: 'warning', module: r.module, href: r.module === 'refereeing' ? `/arbitraje?abrir=${r.id}` : `/negocios?abrir=${r.id}`, action: 'Registrar cobro', decision: true,
      title: `Cobro fuera de plazo: ${r.label}`, detail: `${m(r.amount)}, esperado ${r.date === d.today ? 'hoy' : `el ${formatDay(r.date, 'short')}`}. ¿Ya lo has cobrado?`,
    })),
    ...d.matches.map((x): Insight => ({
      key: `review-${x.id}`, severity: 'info', module: 'refereeing', href: `/arbitraje?abrir=${x.id}`, action: 'Cerrar con notas', decision: true,
      title: `¿Arbitraste ${x.name}?`, detail: `Era ${relativeDay(x.day, d.today)} y sigue como designado.`,
      acts: [{ kind: 'patch', label: 'Sí, arbitrado', entity: 'matches', id: x.id, values: { status: 'done' }, done: 'Partido marcado como arbitrado.' }],
    })),
  ];
  if (d.unverifiedMemories) out.push({
    key: `memories-${d.unverifiedMemories}`, severity: 'info', module: 'memory', href: '/memoria?estado=unverified', action: 'Revisar', decision: true,
    title: `${plural(d.unverifiedMemories, 'recuerdo propuesto', 'recuerdos propuestos')} por confirmar`, detail: 'Los agentes no los tratan como hechos hasta que los confirmes.',
  });
  return sortInsights(out);
}
