import 'server-only';
import { z } from 'zod';
import type { Block } from '@/domain/blocks';
import { MATCH_STATUS } from '@/domain/entities';
import { money, plural } from '@/domain/format';
import { dayIn, formatDateTime, formatMonth, isDay } from '@/domain/time';
import { loadRefereeing, matchIncome, matchName } from '../../services/refereeing';
import { tool } from './types';

const day = z.string().refine(isDay, 'Formato AAAA-MM-DD.').optional();

export const refereeingTools = [
  tool({
    name: 'referee_overview', label: 'Resumen de arbitraje', risk: 'read', agents: ['refereeing', 'kiriki'],
    description: 'Próximas designaciones, partidos arbitrados, ingresos cobrados y pendientes, valoraciones y evolución por competición.',
    schema: z.strictObject({}),
    async run(ctx) {
      const r = await loadRefereeing(ctx);
      const blocks: Block[] = [{ type: 'metrics', title: 'Arbitraje', href: '/arbitraje', items: [
        { label: 'Partidos arbitrados', value: r.done.length, format: 'number' },
        { label: 'Cobrado', value: r.collected, format: 'money' },
        { label: 'Pendiente de cobro', value: r.pending, format: 'money', note: r.unpaid.length ? plural(r.unpaid.length, 'partido', 'partidos') : undefined, tone: r.pending ? 'warn' : undefined },
        { label: 'Nota media del informador', value: r.assessor, format: 'number' },
      ] }];
      if (r.upcoming.length) blocks.push({ type: 'list', title: 'Próximas designaciones', href: '/arbitraje', items: r.upcoming.slice(0, 6).map((m) => ({ text: matchName(m), detail: [formatDateTime(m.startsAt, ctx.tz), m.competition, m.role, m.venue].filter(Boolean).join(' · '), href: `/arbitraje?abrir=${m.id}` })) });
      if (r.byCompetition.length) blocks.push({ type: 'table', title: 'Por competición', href: '/arbitraje?vista=analisis', columns: [{ key: 'k', label: 'Competición' }, { key: 'n', label: 'Partidos', format: 'number' }, { key: 'i', label: 'Ingresos', format: 'money' }, { key: 's', label: 'Mi nota', format: 'number' }, { key: 'a', label: 'Informador', format: 'number' }], rows: r.byCompetition.map((c) => ({ k: c.key, n: c.count, i: c.income, s: c.self, a: c.assessor })) });
      return { summary: `${plural(r.upcoming.length, 'designación próxima', 'designaciones próximas')}, ${money(r.pending, ctx.currency)} por cobrar`, blocks };
    },
  }),
  tool({
    name: 'referee_review', label: 'Errores y progresión arbitral', risk: 'read', agents: ['refereeing'],
    description: 'Errores, aprendizajes y valoraciones anotados en cada partido, y su evolución mensual. Base para proponer planes de entrenamiento.',
    schema: z.strictObject({ from: day, to: day }),
    async run(ctx, i) {
      const r = await loadRefereeing(ctx);
      const ms = r.done.filter((m) => { const d = dayIn(m.startsAt, ctx.tz); return (!i.from || d >= i.from) && (!i.to || d <= i.to); });
      const noted = ms.filter((m) => m.mistakes || m.learnings);
      return {
        summary: `${plural(noted.length, 'partido con notas', 'partidos con notas')} de ${ms.length}`,
        data: { partidos: ms.slice(0, 40).map((m) => ({ fecha: dayIn(m.startsAt, ctx.tz), partido: matchName(m), categoria: m.category, funcion: m.role, miNota: m.selfRating, informador: m.assessorRating, errores: m.mistakes, aprendizajes: m.learnings })), porMes: r.byMonth },
        blocks: [
          { type: 'table', title: 'Evolución mensual', href: '/arbitraje?vista=analisis', columns: [{ key: 'm', label: 'Mes' }, { key: 'n', label: 'Partidos', format: 'number' }, { key: 's', label: 'Mi nota', format: 'number' }, { key: 'a', label: 'Informador', format: 'number' }], rows: r.byMonth.slice(-12).map((x) => ({ m: formatMonth(x.key, 'monthShort'), n: x.count, s: x.self, a: x.assessor })) },
          { type: 'list', title: 'Errores y aprendizajes', href: '/arbitraje', items: noted.slice(0, 8).map((m) => ({ text: matchName(m), detail: [m.mistakes, m.learnings].filter(Boolean).join(' · '), href: `/arbitraje?abrir=${m.id}` })) },
        ],
      };
    },
  }),
  tool({
    name: 'list_matches', label: 'Buscar partidos', risk: 'read', agents: ['refereeing'],
    description: 'Partidos entre fechas, con estado, ingresos y cobro. Devuelve los identificadores para poder modificarlos.',
    schema: z.strictObject({ from: day, to: day, status: z.enum(['scheduled', 'done', 'cancelled']).optional(), onlyUnpaid: z.boolean().default(false) }),
    async run(ctx, i) {
      const r = await loadRefereeing(ctx);
      const ms = (i.onlyUnpaid ? r.unpaid : r.matches).filter((m) => { const d = dayIn(m.startsAt, ctx.tz); return (!i.from || d >= i.from) && (!i.to || d <= i.to) && (!i.status || m.status === i.status); });
      const rows = ms.slice(0, 40).map((m) => ({ id: m.id, d: dayIn(m.startsAt, ctx.tz), p: matchName(m), c: m.competition, s: MATCH_STATUS[m.status as keyof typeof MATCH_STATUS], i: matchIncome(m), paid: m.paidAt }));
      return {
        summary: plural(ms.length, 'partido', 'partidos'), data: rows,
        blocks: [{ type: 'table', title: 'Partidos', href: '/arbitraje', columns: [{ key: 'd', label: 'Fecha', format: 'date' }, { key: 'p', label: 'Partido' }, { key: 'c', label: 'Competición' }, { key: 's', label: 'Estado' }, { key: 'i', label: 'Ingreso', format: 'money' }, { key: 'paid', label: 'Cobrado', format: 'date' }], rows: rows.map(({ id: _id, ...x }) => x), more: Math.max(0, ms.length - 40) || undefined }],
      };
    },
  }),
];
