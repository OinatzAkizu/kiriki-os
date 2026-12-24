import 'server-only';
import { z } from 'zod';
import { findConflicts } from '@/domain/agenda';
import type { Block } from '@/domain/blocks';
import { MILESTONE_STATUS, PRIORITIES, PROJECT_STATUS, STAGES, TASK_KINDS, TASK_STATUS } from '@/domain/entities';
import { money, percent, plural, round2 } from '@/domain/format';
import { PACE_LABEL } from '@/domain/goals';
import { addDays, dayIn, formatDay, isDay, relativeDay } from '@/domain/time';
import { loadAgenda } from '../../services/agenda';
import { loadBusiness } from '../../services/business';
import { loadGoals, loadHabits } from '../../services/goals';
import { loadProject, loadProjects, prioritize } from '../../services/projects';
import { tool } from './types';

const day = z.string().refine(isDay, 'Formato AAAA-MM-DD.');
const label = <T extends Record<string, string>>(map: T, k: string) => map[k as keyof T] ?? k;

export const workTools = [
  tool({
    name: 'projects_overview', label: 'Resumen de proyectos', risk: 'read', agents: ['software', 'kiriki', 'business', 'productivity'],
    description: 'Todos los proyectos con su estado, progreso de tareas, errores abiertos y próxima versión.',
    schema: z.strictObject({}),
    async run(ctx) {
      const { projects } = await loadProjects(ctx);
      return {
        summary: plural(projects.length, 'proyecto', 'proyectos'),
        data: projects.map((p) => ({ id: p.id, nombre: p.name, estado: p.status, prioridad: p.priority, tareas: p.total, hechas: p.done, erroresAbiertos: p.openBugs, proximaVersion: p.next && { titulo: p.next.title, version: p.next.version, fecha: p.next.dueDate }, fechaObjetivo: p.dueDate, descripcion: p.description })),
        blocks: [{ type: 'table', title: 'Proyectos', href: '/proyectos', columns: [{ key: 'n', label: 'Proyecto' }, { key: 's', label: 'Estado' }, { key: 'p', label: 'Progreso', format: 'percent' }, { key: 'b', label: 'Errores', format: 'number' }, { key: 'v', label: 'Próxima versión' }, { key: 'd', label: 'Prevista', format: 'date' }],
          rows: projects.map((p) => ({ n: p.name, s: label(PROJECT_STATUS, p.status), p: p.total ? p.done / p.total : null, b: p.openBugs, v: p.next ? (p.next.version ?? p.next.title) : null, d: p.next?.dueDate ?? null })) }],
      };
    },
  }),
  tool({
    name: 'project_detail', label: 'Detalle de un proyecto', risk: 'read', agents: ['software', 'productivity'],
    description: 'Roadmap, versiones, tareas, errores y funcionalidades de un proyecto. Necesita el id que devuelve projects_overview.',
    schema: z.strictObject({ projectId: z.uuid() }),
    async run(ctx, i) {
      const d = await loadProject(ctx, i.projectId);
      const open = d.tasks.filter((k) => k.status !== 'done');
      return {
        summary: `${d.project.name}: ${plural(open.length, 'tarea abierta', 'tareas abiertas')}`,
        data: {
          proyecto: { nombre: d.project.name, descripcion: d.project.description, estado: d.project.status, repositorio: d.project.repoUrl },
          versiones: d.milestones.map((m) => ({ id: m.id, version: m.version, titulo: m.title, estado: m.status, fecha: m.dueDate, alcance: m.notes })),
          tareas: d.tasks.slice(0, 80).map((k) => ({ id: k.id, titulo: k.title, tipo: k.kind, estado: k.status, prioridad: k.priority, fecha: k.dueDate, versionId: k.milestoneId, notas: k.notes })),
        },
        blocks: [
          { type: 'table', title: `Roadmap de ${d.project.name}`, href: `/proyectos/${d.project.id}`, columns: [{ key: 'v', label: 'Versión' }, { key: 't', label: 'Título' }, { key: 's', label: 'Estado' }, { key: 'd', label: 'Fecha', format: 'date' }], rows: d.milestones.map((m) => ({ v: m.version, t: m.title, s: label(MILESTONE_STATUS, m.status), d: m.dueDate })) },
          { type: 'table', title: 'Trabajo abierto', href: `/proyectos/${d.project.id}`, columns: [{ key: 't', label: 'Título' }, { key: 'k', label: 'Tipo' }, { key: 'p', label: 'Prioridad' }, { key: 'd', label: 'Límite', format: 'date' }], rows: open.slice(0, 15).map((k) => ({ t: k.title, k: label(TASK_KINDS, k.kind), p: label(PRIORITIES, k.priority), d: k.dueDate })), more: Math.max(0, open.length - 15) || undefined },
        ],
      };
    },
  }),
  tool({
    name: 'business_pipeline', label: 'Cartera de oportunidades', risk: 'read', agents: ['business', 'kiriki', 'finance'],
    description: 'Ideas, clientes y encargos por fase, con valor, probabilidad y siguiente paso.',
    schema: z.strictObject({}),
    async run(ctx) {
      const b = await loadBusiness(ctx);
      return {
        summary: `${plural(b.open.length, 'oportunidad abierta', 'oportunidades abiertas')}, ${money(b.potential, ctx.currency)}`,
        data: { resumen: { potencial: b.potential, ponderado: b.weighted, sinProbabilidad: b.withoutOdds, cobrado: b.collected, porCobrar: b.toCollect }, oportunidades: b.all.map((o) => ({ id: o.id, nombre: o.name, tipo: o.kind, fase: o.stage, ingreso: o.value, coste: o.cost, probabilidad: o.probability, siguientePaso: o.nextAction, fechaPaso: o.nextActionDate, competencia: o.competitors, notas: o.notes })) },
        blocks: [
          { type: 'metrics', title: 'Negocio', href: '/negocios', items: [{ label: 'Valor abierto', value: b.potential, format: 'money' }, { label: 'Ponderado por probabilidad', value: b.weighted, format: 'money', note: b.withoutOdds ? `${b.withoutOdds} sin probabilidad` : undefined }, { label: 'Por cobrar', value: b.toCollect, format: 'money' }] },
          { type: 'table', title: 'Oportunidades abiertas', href: '/negocios', columns: [{ key: 'n', label: 'Oportunidad' }, { key: 's', label: 'Fase' }, { key: 'v', label: 'Ingreso', format: 'money' }, { key: 'm', label: 'Margen', format: 'percent' }, { key: 'a', label: 'Siguiente paso' }, { key: 'd', label: 'Fecha', format: 'date' }],
            rows: b.open.map((o) => ({ n: o.name, s: label(STAGES, o.stage), v: o.value, m: o.value && o.cost !== null ? (o.value - o.cost) / o.value : null, a: o.nextAction, d: o.nextActionDate })) },
        ],
      };
    },
  }),
  tool({
    name: 'calculate_quote', label: 'Calcular presupuesto', risk: 'read', agents: ['business'],
    description: 'Calcula un presupuesto con líneas, descuento, IVA y margen. No lo envía ni lo guarda. Usa solo precios que haya dado el usuario; si faltan, pregúntaselos.',
    schema: z.strictObject({
      title: z.string().min(1).max(120),
      items: z.array(z.strictObject({ concept: z.string().min(1).max(160), quantity: z.number().positive().max(1e6), unitPrice: z.number().min(0).max(1e9), unitCost: z.number().min(0).max(1e9).optional() })).min(1).max(40),
      discountPercent: z.number().min(0).max(100).default(0),
      vatPercent: z.number().min(0).max(100).default(21),
    }),
    async run(ctx, i) {
      const lines = i.items.map((x) => ({ ...x, total: round2(x.quantity * x.unitPrice) }));
      const subtotal = round2(lines.reduce((a, x) => a + x.total, 0));
      const discount = round2((subtotal * i.discountPercent) / 100);
      const base = round2(subtotal - discount);
      const vat = round2((base * i.vatPercent) / 100);
      const known = i.items.every((x) => x.unitCost !== undefined);
      const cost = round2(i.items.reduce((a, x) => a + x.quantity * (x.unitCost ?? 0), 0));
      return {
        summary: `${i.title}: ${money(round2(base + vat), ctx.currency)}`,
        blocks: [
          { type: 'table', title: i.title, columns: [{ key: 'c', label: 'Concepto' }, { key: 'q', label: 'Cantidad', format: 'number' }, { key: 'u', label: 'Precio', format: 'money' }, { key: 't', label: 'Total', format: 'money' }], rows: lines.map((x) => ({ c: x.concept, q: x.quantity, u: x.unitPrice, t: x.total })) },
          { type: 'metrics', title: 'Totales', items: [
            { label: 'Base imponible', value: base, format: 'money', note: discount ? `descuento de ${money(discount, ctx.currency)}` : undefined }, { label: `IVA (${i.vatPercent} %)`, value: vat, format: 'money' }, { label: 'Total', value: round2(base + vat), format: 'money' },
            ...(known ? [{ label: 'Margen', value: round2(base - cost), format: 'money' as const, note: base ? percent((base - cost) / base) : undefined }] : []),
          ] },
        ],
      };
    },
  }),
  tool({
    name: 'agenda', label: 'Agenda y conflictos', risk: 'read', agents: ['productivity', 'kiriki', 'refereeing'],
    description: 'Todo lo que tiene fecha entre dos días: eventos, partidos, tareas, plazos y entregas. Señala los solapamientos.',
    schema: z.strictObject({ from: day, to: day }),
    async run(ctx, i) {
      const today = dayIn(new Date(), ctx.tz);
      const items = await loadAgenda(ctx, i.from, i.to < i.from ? i.from : i.to);
      const conflicts = findConflicts(items);
      const blocks: Block[] = [{ type: 'list', title: `Agenda del ${formatDay(i.from, 'short')} al ${formatDay(i.to, 'short')}`, href: '/calendario', items: items.slice(0, 40).map((x) => ({ text: x.title, detail: [relativeDay(x.day, today), x.time, x.detail].filter(Boolean).join(' · '), tone: x.done ? 'muted' as const : undefined, href: x.href })) }];
      if (conflicts.length) blocks.unshift({ type: 'list', title: 'Solapamientos', href: '/calendario', items: conflicts.map(({ a, b }) => ({ text: `${a.title} y ${b.title}`, detail: `${formatDay(a.day, 'short')}, ${a.time} y ${b.time}`, tone: 'warn' as const })) });
      return { summary: `${plural(items.length, 'compromiso', 'compromisos')}${conflicts.length ? `, ${plural(conflicts.length, 'solapamiento', 'solapamientos')}` : ''}`, blocks };
    },
  }),
  tool({
    name: 'list_tasks', label: 'Tareas pendientes', risk: 'read', agents: ['productivity', 'kiriki', 'software'],
    description: 'Tareas ordenadas por urgencia: vencidas, prioridad y fecha. Devuelve los identificadores para poder completarlas.',
    schema: z.strictObject({ status: z.enum(['open', 'todo', 'doing', 'done']).default('open') }),
    async run(ctx, i) {
      const today = dayIn(new Date(), ctx.tz);
      const { tasks } = await loadProjects(ctx);
      const found = prioritize(tasks.filter((k) => (i.status === 'open' ? k.status !== 'done' : k.status === i.status)), today);
      const late = found.filter((k) => k.status !== 'done' && k.dueDate && k.dueDate < today).length;
      return {
        summary: `${plural(found.length, 'tarea', 'tareas')}${late ? `, ${plural(late, 'vencida', 'vencidas')}` : ''}`,
        data: found.slice(0, 60).map((k) => ({ id: k.id, titulo: k.title, prioridad: k.priority, estado: k.status, fecha: k.dueDate, vencida: !!k.dueDate && k.dueDate < today, proyecto: k.project })),
        blocks: [{ type: 'table', title: 'Tareas', href: '/proyectos?vista=tareas', columns: [{ key: 't', label: 'Tarea' }, { key: 'p', label: 'Prioridad' }, { key: 's', label: 'Estado' }, { key: 'd', label: 'Límite', format: 'date' }, { key: 'r', label: 'Proyecto' }], rows: found.slice(0, 20).map((k) => ({ t: k.title, p: label(PRIORITIES, k.priority), s: label(TASK_STATUS, k.status), d: k.dueDate, r: k.project })), more: Math.max(0, found.length - 20) || undefined }],
      };
    },
  }),
  tool({
    name: 'goals_overview', label: 'Objetivos', risk: 'read', agents: ['productivity', 'kiriki', 'finance', 'trading', 'refereeing', 'business'],
    description: 'Objetivos activos con su progreso y si van en ritmo respecto al plazo.',
    schema: z.strictObject({}),
    async run(ctx) {
      const goals = (await loadGoals(ctx)).filter((g) => g.status === 'active');
      return {
        summary: `${plural(goals.length, 'objetivo activo', 'objetivos activos')}, ${goals.filter((g) => ['behind', 'overdue'].includes(g.progress.pace)).length} por detrás`,
        data: goals.map((g) => ({ id: g.id, titulo: g.title, area: g.area, inicio: g.startValue, actual: g.progress.current, meta: g.target, progreso: round2(g.progress.ratio), plazoConsumido: g.progress.elapsed, ritmo: PACE_LABEL[g.progress.pace], limite: g.dueDate })),
        blocks: [{ type: 'table', title: 'Objetivos activos', href: '/objetivos', columns: [{ key: 't', label: 'Objetivo' }, { key: 'c', label: 'Actual', format: 'number' }, { key: 'g', label: 'Meta', format: 'number' }, { key: 'p', label: 'Progreso', format: 'percent' }, { key: 'r', label: 'Ritmo' }, { key: 'd', label: 'Límite', format: 'date' }], rows: goals.map((g) => ({ t: g.title, c: g.progress.current, g: g.target, p: g.progress.ratio, r: PACE_LABEL[g.progress.pace], d: g.dueDate })) }],
      };
    },
  }),
  tool({
    name: 'habits_overview', label: 'Hábitos', risk: 'read', agents: ['productivity'],
    description: 'Cumplimiento de los hábitos esta semana y semanas seguidas cumpliendo.',
    schema: z.strictObject({}),
    async run(ctx) {
      const habits = (await loadHabits(ctx)).filter((h) => !h.archived);
      return { summary: plural(habits.length, 'hábito', 'hábitos'), blocks: [{ type: 'table', title: 'Hábitos', href: '/objetivos?vista=habitos', columns: [{ key: 'n', label: 'Hábito' }, { key: 'w', label: 'Esta semana' }, { key: 's', label: 'Semanas seguidas', format: 'number' }], rows: habits.map((h) => ({ n: h.name, w: `${h.thisWeek} de ${h.weeklyTarget}`, s: h.streak })) }] };
    },
  }),
  tool({
    name: 'complete_task', label: 'Completar una tarea', risk: 'write', permission: 'allow', agents: ['productivity', 'software', 'kiriki'],
    description: 'Marca una tarea como hecha. Solo cuando el usuario diga que está terminada.',
    schema: z.strictObject({ taskId: z.uuid() }),
    async describe(i, ctx) { const { getRecord } = await import('../../services/records'); return `Marcar como hecha: ${(await getRecord(ctx, 'tasks', String(i.taskId))).title}`; },
    async run(ctx, i) {
      const { updateRecord } = await import('../../services/records');
      const row = await updateRecord(ctx, 'tasks', i.taskId, { status: 'done' });
      return { summary: `Tarea hecha: ${row.title}`, data: { ok: true, titulo: row.title }, blocks: [{ type: 'record', title: 'Tarea completada', href: '/proyectos?vista=tareas', fields: [{ label: 'Tarea', value: String(row.title) }] }] };
    },
  }),
  tool({
    name: 'week_ahead', label: 'Carga de la semana', risk: 'read', agents: ['productivity'],
    description: 'Compromisos y tareas de los próximos 7 días, contados por día, para planificar.',
    schema: z.strictObject({}),
    async run(ctx) {
      const today = dayIn(new Date(), ctx.tz);
      const items = (await loadAgenda(ctx, today, addDays(today, 6))).filter((x) => !x.done);
      const bars = Array.from({ length: 7 }, (_, n) => addDays(today, n)).map((d) => ({ label: formatDay(d, 'weekday'), value: items.filter((x) => x.day === d).length }));
      return { summary: `${plural(items.length, 'compromiso', 'compromisos')} en 7 días`, blocks: [{ type: 'bars', title: 'Compromisos por día', href: '/calendario', format: 'number', bars }] };
    },
  }),
];
