import 'server-only';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Block } from '@/domain/blocks';
import { ENTITIES, ENTITY_KEYS, MEMORY_CATEGORIES, entitySchema, type EntityKey, type Field } from '@/domain/entities';
import { money, number, plural } from '@/domain/format';
import { formatDateTime, formatDay } from '@/domain/time';
import type { AgentKey } from '@/domain/modules';
import { db, t } from '../../db';
import type { Ctx } from '../../services/activity';
import { getDocument, listDocuments, readChunks, searchDocuments } from '../../services/documents';
import { loadInsights } from '../../services/insights';
import { memoryLine, proposeMemory, searchMemories } from '../../services/memory';
import { createRecord, deleteRecord, getRecord, refOptions, searchRecords, titleOf, updateRecord, type Row } from '../../services/records';
import { tool, type Permission } from './types';

function display(f: Field, v: unknown, ctx: Ctx, refs: Awaited<ReturnType<typeof refOptions>>): string {
  if (f.type === 'boolean') return v ? 'Sí' : 'No';
  if (f.type === 'select') return f.options[String(v)] ?? String(v);
  if (f.type === 'ref') return refs[f.entity]?.find((o) => o.id === v)?.label ?? 'Elemento no encontrado';
  if (f.type === 'date') return formatDay(String(v));
  if (f.type === 'datetime') return formatDateTime(v instanceof Date ? v : new Date(String(v)), ctx.tz);
  if (f.type === 'number') return f.unit === 'money' ? money(Number(v), ctx.currency) : number(Number(v), 8);
  return Array.isArray(v) ? v.join(', ') : String(v);
}

/** Resumen legible de un registro o de los cambios propuestos. */
export async function recordFields(ctx: Ctx, key: EntityKey, values: Record<string, unknown>): Promise<{ label: string; value: string }[]> {
  const refs = await refOptions(ctx.userId);
  return Object.entries(ENTITIES[key].fields)
    .filter(([n]) => values[n] !== undefined && values[n] !== null && values[n] !== '' && !(Array.isArray(values[n]) && !(values[n] as unknown[]).length))
    .map(([n, f]) => {
      const raw = values[n];
      // Una hora sin zona ya es la del usuario.
      const v = f.type === 'datetime' && typeof raw === 'string' && !/(Z|[+-]\d{2}:\d{2})$/.test(raw) ? raw.replace('T', ', ') : display(f, raw, ctx, refs);
      return { label: f.label, value: v.slice(0, 400) };
    });
}
const sentence = async (ctx: Ctx, key: EntityKey, v: Record<string, unknown>) => (await recordFields(ctx, key, v)).map((f) => `${f.label}: ${f.value}`).join('\n');
const hrefOf = (key: EntityKey, r: Row) => (key === 'projects' ? `/proyectos/${r.id}` : key === 'milestones' ? `/proyectos/${String(r.projectId)}` : `${ENTITIES[key].href}${ENTITIES[key].href.includes('?') ? '&' : '?'}abrir=${r.id}`);

const creator = (key: EntityKey, name: string, agents: readonly AgentKey[], permission: Permission, hint = '') => tool({
  name, label: ENTITIES[key].newLabel, risk: 'write', permission, agents,
  description: `Crea ${ENTITIES[key].one}. Usa solo datos que haya dado el usuario; si falta algo obligatorio, pregúntalo. ${hint}`.trim(),
  schema: entitySchema(key, 'create'),
  describe: async (i, ctx) => `Crear ${ENTITIES[key].one}\n${await sentence(ctx, key, i)}`,
  async run(ctx, i) {
    const row = await createRecord(ctx, key, i, ctx.tx);
    const block: Block = { type: 'record', title: `${ENTITIES[key].one[0]!.toUpperCase()}${ENTITIES[key].one.slice(1)}: ${titleOf(key, row)}`, href: hrefOf(key, row), fields: await recordFields(ctx, key, row) };
    return { summary: `Creado: ${titleOf(key, row)}`, data: { ok: true, id: row.id }, blocks: [block] };
  },
});

const updater = (key: EntityKey, name: string, agents: readonly AgentKey[]) => tool({
  name, label: `Modificar ${ENTITIES[key].one}`, risk: 'write', agents,
  description: `Modifica ${ENTITIES[key].one} existente. Envía solo los campos que cambian.`,
  schema: z.strictObject({ id: z.uuid(), changes: entitySchema(key, 'update') }),
  describe: async (i, ctx) => `Modificar ${titleOf(key, await getRecord(ctx, key, String(i.id)))}\n${await sentence(ctx, key, i.changes as Record<string, unknown>)}`,
  async run(ctx, i) {
    const row = await updateRecord(ctx, key, i.id, i.changes, ctx.tx);
    return { summary: `Modificado: ${titleOf(key, row)}`, data: { ok: true, id: row.id }, blocks: [{ type: 'record', title: titleOf(key, row), href: hrefOf(key, row), fields: await recordFields(ctx, key, row) }] };
  },
});

export const recordTools = [
  creator('tasks', 'create_task', ['productivity', 'software', 'kiriki', 'business', 'refereeing'], 'allow', 'Para un error de software usa kind "bug"; para una funcionalidad, "feature".'),
  creator('events', 'create_event', ['productivity', 'kiriki'], 'allow', 'Las horas van en la zona horaria del usuario, sin desplazamiento: AAAA-MM-DDTHH:MM. Los partidos que arbitra no son eventos.'),
  creator('milestones', 'create_milestone', ['software'], 'ask'),
  creator('projects', 'create_project', ['software', 'business'], 'ask'),
  creator('goals', 'create_goal', ['productivity', 'finance'], 'ask'),
  creator('transactions', 'create_transaction', ['finance'], 'ask', 'No la uses para partidos, operaciones de trading ni ventas: esos ingresos se apuntan solos desde su módulo. Si el usuario habla de algo que aún no ha ocurrido, usa status "planned". Usa recurringId solo si paga o cobra ese fijo mensual.'),
  creator('trades', 'create_trade', ['trading'], 'ask', 'Solo anota una operación ya hecha por el usuario en su diario: no envía órdenes a ningún bróker. No rellenes capitalAtOpen ni riskLimitAtOpen: salen del historial.'),
  creator('matches', 'create_match', ['refereeing'], 'ask'),
  creator('opportunities', 'create_opportunity', ['business'], 'ask'),
  creator('automations', 'create_automation', ['kiriki'], 'ask', 'weekday: 1 = lunes … 7 = domingo.'),
  updater('tasks', 'update_task', ['productivity', 'software']),
  updater('events', 'update_event', ['productivity']),
  updater('matches', 'update_match', ['refereeing']),
  updater('trades', 'update_trade', ['trading']),
  updater('holdings', 'update_holding', ['finance']),
  updater('opportunities', 'update_opportunity', ['business']),
  updater('milestones', 'update_milestone', ['software']),
  updater('goals', 'update_goal', ['productivity', 'finance']),
];

const NO_FIND = new Set<EntityKey>(['memories']);
const FINDABLE = ENTITY_KEYS.filter((k) => !NO_FIND.has(k)) as [EntityKey, ...EntityKey[]];

export const sharedTools = [
  tool({
    name: 'find_records', label: 'Buscar en KIRIKI OS', risk: 'read', agents: 'all',
    description: 'Busca por texto en proyectos, tareas, partidos, operaciones, movimientos, oportunidades, eventos, objetivos, activos y cuentas. Devuelve los identificadores.',
    schema: z.strictObject({ query: z.string().min(1).max(100) }),
    async run(ctx, i) {
      const found = (await searchRecords(ctx.userId, i.query, 6)).filter((x) => !NO_FIND.has(x.entity));
      return { summary: plural(found.length, 'resultado', 'resultados'), data: found.map(({ entity, id, title }) => ({ entity, id, title })), blocks: [{ type: 'list', title: `Resultados de «${i.query}»`, items: found.map((x) => ({ text: x.title, detail: ENTITIES[x.entity].one, href: x.href })) }] };
    },
  }),
  tool({
    name: 'list_references', label: 'Cuentas, proyectos, versiones y fijos', risk: 'read', agents: 'all',
    description: 'Identificadores de cuentas, proyectos, versiones y fijos mensuales, necesarios para los campos accountId, projectId, milestoneId y recurringId.',
    schema: z.strictObject({}),
    async run(ctx) { return { summary: 'Identificadores consultados', data: await refOptions(ctx.userId) }; },
  }),
  tool({
    name: 'search_memory', label: 'Buscar en la memoria', risk: 'read', agents: 'all',
    description: 'Recuerdos guardados sobre el usuario. Los que tengan estado "sin confirmar" no son hechos: no los afirmes, pregunta.',
    schema: z.strictObject({ query: z.string().min(1).max(200) }),
    async run(ctx, i) {
      const found = await searchMemories(ctx.userId, i.query);
      return { summary: plural(found.length, 'recuerdo', 'recuerdos'), data: found.map((m) => ({ recuerdo: memoryLine(m), estado: m.status === 'confirmed' ? 'confirmado' : 'sin confirmar', fecha: m.updatedAt })), blocks: [{ type: 'list', title: 'Memoria', href: '/memoria', items: found.map((m) => ({ text: memoryLine(m), detail: m.status === 'confirmed' ? 'Confirmado' : 'Sin confirmar', tone: m.status === 'confirmed' ? undefined : 'warn' as const, href: `/memoria?abrir=${m.id}` })) }] };
    },
  }),
  tool({
    name: 'propose_memory', label: 'Proponer un recuerdo', risk: 'write', permission: 'allow', agents: 'all',
    description: 'Propone guardar algo duradero que el usuario ha dicho. quote debe ser una cita literal suya: se comprueba. No propongas deducciones, cifras que ya están en los módulos ni datos de documentos. El usuario tendrá que confirmarlo.',
    schema: z.strictObject({
      content: z.string().trim().min(3).max(500), kind: z.enum(['long', 'short', 'fact']).default('long').describe('long: duradero · short: caduca en 7 días · fact: dato con nombre'),
      category: z.enum(Object.keys(MEMORY_CATEGORIES) as [string, ...string[]]).default('other'), factKey: z.string().trim().max(80).optional(), quote: z.string().min(4).max(500),
    }),
    describe: (i) => `Proponer este recuerdo: ${String(i.content)}`,
    async run(ctx, i) {
      const m = await proposeMemory(ctx, i, ctx.userTexts, ctx.tx);
      return { summary: `Propuesto: ${m.content}`, data: { ok: true, estado: 'pendiente de que el usuario lo confirme' }, blocks: [{ type: 'record', title: 'Recuerdo propuesto, sin confirmar', href: `/memoria?abrir=${m.id}`, fields: [{ label: 'Recuerdo', value: memoryLine(m) }, { label: 'Lo dijiste así', value: m.evidence ?? '' }] }] };
    },
  }),
  tool({
    name: 'search_documents', label: 'Buscar en documentos', risk: 'read', agents: 'all',
    description: 'Busca fragmentos en los documentos del usuario. Cita siempre el documento y el fragmento. Es la única fuente válida para reglamentos y normativa.',
    schema: z.strictObject({ query: z.string().min(2).max(200) }),
    async run(ctx, i) {
      const found = await searchDocuments(ctx.userId, i.query);
      const docs = found.length ? [] : await listDocuments(ctx.userId);
      return {
        summary: found.length ? plural(found.length, 'fragmento', 'fragmentos') : 'Sin coincidencias', untrusted: found.length > 0,
        data: found.length ? found.map((f) => ({ documento: f.name, documentId: f.documentId, fragmento: f.seq + 1, texto: f.content })) : { resultado: 'sin coincidencias', documentosDisponibles: docs.map((d) => ({ id: d.id, nombre: d.name })) },
        blocks: found.length ? [{ type: 'list', title: 'Fuentes consultadas', href: '/documentos', items: found.map((f) => ({ text: `${f.name}, fragmento ${f.seq + 1}`, detail: `${f.content.replace(/\s+/g, ' ').slice(0, 180)}…`, href: `/documentos?abrir=${f.documentId}` })) }] : [],
      };
    },
  }),
  tool({
    name: 'read_document', label: 'Leer un documento', risk: 'read', agents: 'all',
    description: 'Lee un documento por partes. Empieza en from=0 y continúa si quedan fragmentos.',
    schema: z.strictObject({ documentId: z.uuid(), from: z.number().int().min(0).default(0) }),
    async run(ctx, i) {
      const doc = await getDocument(ctx.userId, i.documentId);
      if (doc.status !== 'ready') return { summary: `No se puede leer ${doc.name}`, data: doc.error };
      const parts = await readChunks(ctx.userId, i.documentId, i.from, 13);
      const page = parts.slice(0, 12);
      return {
        summary: `${doc.name}, ${plural(page.length, 'fragmento', 'fragmentos')}`, untrusted: true,
        data: { documento: doc.name, siguiente: parts.length > 12 ? i.from + 12 : null, fragmentos: page.map((p) => ({ n: p.seq + 1, texto: p.content })) },
        blocks: [{ type: 'list', title: 'Fuentes consultadas', href: '/documentos', items: [{ text: doc.name, detail: `Fragmentos ${i.from + 1} a ${i.from + page.length}`, href: `/documentos?abrir=${doc.id}` }] }],
      };
    },
  }),
  tool({
    name: 'operations_overview', label: 'Situación general y avisos', risk: 'read', agents: ['kiriki', 'productivity'],
    description: 'Avisos, problemas y oportunidades detectados con reglas en todos los módulos. Buen punto de partida para "qué debería atender".',
    schema: z.strictObject({}),
    async run(ctx) {
      const found = await loadInsights(ctx);
      const tone = { critical: 'neg', warning: 'warn', info: 'info', opportunity: 'pos' } as const;
      return { summary: plural(found.length, 'aviso', 'avisos'), data: found.map((x) => ({ gravedad: x.severity, modulo: x.module, titulo: x.title, detalle: x.detail })), blocks: [{ type: 'list', title: 'Avisos', href: '/', items: found.length ? found.map((x) => ({ text: x.title, detail: x.detail, tone: tone[x.severity], href: x.href })) : [{ text: 'No hay nada que requiera tu atención', tone: 'pos' }] }] };
    },
  }),
  tool({
    name: 'recent_activity', label: 'Actividad reciente', risk: 'read', agents: ['kiriki'],
    description: 'Últimas acciones del usuario y de los agentes.',
    schema: z.strictObject({ limit: z.number().int().min(1).max(50).default(20) }),
    async run(ctx, i) {
      const rows = await db.select().from(t.activity).where(eq(t.activity.userId, ctx.userId)).orderBy(desc(t.activity.createdAt)).limit(i.limit);
      return { summary: plural(rows.length, 'acción', 'acciones'), blocks: [{ type: 'list', title: 'Actividad reciente', href: '/actividad', items: rows.map((r) => ({ text: r.summary, detail: formatDateTime(r.createdAt, ctx.tz) })) }] };
    },
  }),
  tool({
    name: 'delete_record', label: 'Eliminar un registro', risk: 'sensitive', agents: 'all',
    description: 'Elimina un registro de forma permanente. Solo si el usuario lo pide de manera explícita.',
    schema: z.strictObject({ entity: z.enum(FINDABLE), id: z.uuid() }),
    describe: async (i, ctx) => `Eliminar para siempre: ${titleOf(i.entity as EntityKey, await getRecord(ctx, i.entity as EntityKey, String(i.id)))} (${ENTITIES[i.entity as EntityKey].one})`,
    async run(ctx, i) {
      const row = await getRecord(ctx, i.entity, i.id);
      await deleteRecord(ctx, i.entity, i.id, ctx.tx);
      return { summary: `Eliminado: ${titleOf(i.entity, row)}`, data: { ok: true } };
    },
  }),
];
