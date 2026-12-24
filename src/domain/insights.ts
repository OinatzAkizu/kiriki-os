import type { Conflict } from './agenda';
import { money, percent, plural } from './format';
import type { ModuleKey } from './modules';
import { diffDays, formatDay, formatMonth, relativeDay, type Day } from './time';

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
}

export interface InsightInput {
  today: Day;
  currency: string;
  pendingApprovals: number;
  unverifiedMemories: number;
  failedAutomations: { id: string; name: string; error: string | null; at: string }[];
  overdueTasks: { id: string; title: string; dueDate: Day }[];
  conflicts: Conflict[];
  unpaidMatches: { id: string; name: string; day: Day; amount: number }[];
  unreviewedMatches: { id: string; name: string; day: Day }[];
  expense: { month: number; average: number; months: number; monthKey: string };
  spikes: { category: string; amount: number; average: number }[];
  forecast: { month: string; balance: number }[];
  staleHoldings: { id: string; name: string; priceDate: Day }[];
  detectedRecurring: { name: string; amount: number; months: number }[];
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

  if (d.pendingApprovals) out.push({
    key: `approvals-${d.pendingApprovals}`, severity: 'critical', module: 'agents', href: '/agentes?vista=aprobaciones', action: 'Revisar',
    title: `${plural(d.pendingApprovals, 'acción espera', 'acciones esperan')} tu aprobación`, detail: 'Un agente se ha detenido hasta que decidas.',
  });
  const negative = d.forecast.find((f) => f.balance < 0);
  if (negative) out.push({
    key: `negative-${negative.month}`, severity: 'critical', module: 'finance', href: '/finanzas?vista=prevision', action: 'Ver previsión',
    title: 'La previsión deja tu liquidez en negativo', detail: `Con tus fijos y tu gasto medio, llegarías a ${m(negative.balance)} al cierre de ${formatMonth(negative.month)}.`,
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
    title: `Riesgo excesivo en ${o.symbol}`, detail: `Arriesgaste ${m(o.risk)} el ${formatDay(o.day, 'short')}; tu límite es ${m(o.limit)} por operación.`,
  });
  if (d.offPlan.count >= 2 && d.offPlan.net < 0) out.push({
    key: `offplan-${d.offPlan.count}`, severity: 'warning', module: 'trading', href: '/trading?vista=plan', action: 'Ver desviaciones',
    title: `Operar fuera del plan te ha costado ${m(-d.offPlan.net)}`, detail: `${d.offPlan.count} de tus ${d.offPlan.total} operaciones de los últimos 30 días.`,
  });
  const late = d.unpaidMatches.filter((x) => diffDays(x.day, d.today) > 30);
  if (late.length) out.push({
    key: `unpaid-${late.map((x) => x.id.slice(0, 8)).join('')}`, severity: 'warning', module: 'refereeing', href: '/arbitraje?vista=cobros', action: 'Ver cobros',
    title: `${plural(late.length, 'partido sin cobrar', 'partidos sin cobrar')} desde hace más de 30 días`, detail: `Suman ${m(late.reduce((a, x) => a + x.amount, 0))}. El más antiguo es ${late[0]!.name}.`,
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
    key: `recurring-${r.name}`, severity: 'opportunity', module: 'finance', href: '/finanzas?vista=prevision', action: 'Añadir como fijo',
    title: `«${r.name}» se repite cada mes`, detail: `${m(r.amount)} durante ${r.months} meses seguidos. Si lo añades como fijo, la previsión será más precisa.`,
  });
  if (d.unreviewedMatches.length) out.push({
    key: `review-${d.unreviewedMatches.map((x) => x.id.slice(0, 8)).join('')}`, severity: 'info', module: 'refereeing', href: `/arbitraje?abrir=${d.unreviewedMatches[0]!.id}`, action: 'Cerrar partido',
    title: `${plural(d.unreviewedMatches.length, 'partido ya jugado sigue', 'partidos ya jugados siguen')} como designado`, detail: `${d.unreviewedMatches[0]!.name}, ${formatDay(d.unreviewedMatches[0]!.day, 'short')}.`,
  });
  if (d.staleHoldings.length) out.push({
    key: `stale-${d.staleHoldings.map((x) => x.id.slice(0, 8)).join('')}-${d.today.slice(0, 7)}`, severity: 'info', module: 'finance', href: '/finanzas?vista=inversiones', action: 'Actualizar precios',
    title: `${plural(d.staleHoldings.length, 'activo con el precio desactualizado', 'activos con el precio desactualizado')}`, detail: `${d.staleHoldings.map((x) => x.name).slice(0, 3).join(', ')}: más de 30 días sin actualizar.`,
  });
  if (d.unverifiedMemories) out.push({
    key: `memories-${d.unverifiedMemories}`, severity: 'info', module: 'memory', href: '/memoria?estado=unverified', action: 'Revisar',
    title: `${plural(d.unverifiedMemories, 'recuerdo propuesto', 'recuerdos propuestos')} por confirmar`, detail: 'Los agentes no los tratan como hechos hasta que los confirmes.',
  });
  return out.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}
