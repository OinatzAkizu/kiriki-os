import { describe, expect, it } from 'vitest';
import { agendaState, type AgendaItem } from '@/domain/agenda';
import { verdictOf, CAPABILITY_KEYS, type CapabilityReport } from '@/domain/capabilities';
import { buildDecisions } from '@/domain/insights';
import { monthsOf, periodOf } from '@/domain/period';
import { HOME_BLOCKS, layoutHome, preferencesSchema } from '@/domain/preferences';
import { dayPriorities } from '@/domain/priorities';
import { mergeLatest } from '@/domain/thread';

const today = '2026-03-15';
const item = (p: Partial<AgendaItem>): AgendaItem => ({ id: 'x', source: 'event', title: 'x', day: today, href: '', ...p });

it('distingue compromisos pasados, en curso y futuros por la hora, no por el día', () => {
  const at = (h: string) => new Date(`${today}T${h}:00Z`);
  const meeting = item({ startsAt: at('10:00'), endsAt: at('11:00') });
  expect(['09:59', '10:00', '10:59', '11:00'].map((h) => agendaState(meeting, at(h), today))).toEqual(['upcoming', 'ongoing', 'ongoing', 'past']);
  // Sin hora de fin, un partido dura dos horas.
  expect(agendaState(item({ source: 'match', startsAt: at('10:00') }), at('11:30'), today)).toBe('ongoing');
  expect(['2026-03-14', today, '2026-03-16'].map((day) => agendaState(item({ day }), at('12:00'), today))).toEqual(['past', 'ongoing', 'upcoming']);
});

it('ordena las prioridades del día y explica cada una', () => {
  const task = (id: string, p: object) => ({ id, title: id, dueDate: null, priority: 'normal', status: 'todo', project: null, ...p });
  const list = dayPriorities([
    task('sin plazo', {}), task('hecha', { status: 'done', dueDate: today }), task('pronto', { dueDate: '2026-03-17' }), task('importante', { priority: 'high' }), task('hoy', { dueDate: today }), task('vencida', { dueDate: '2026-03-13' }),
  ], [item({ id: 'g', source: 'goal', title: 'objetivo' }), item({ id: 'e', title: 'cita' })], today);
  expect(list.map((p) => p.title)).toEqual(['vencida', 'hoy', 'objetivo', 'importante', 'pronto']);
  expect(list.every((p) => p.reason)).toBe(true);
});

it('un permiso pendiente no se puede descartar y va primero', () => {
  const d = buildDecisions({ today, currency: 'EUR', approvals: [{ id: 'p', label: 'Eliminar', agent: 'KIRIKI' }], unverifiedMemories: 2, planned: [{ id: 't', label: 'Seguro', kind: 'expense', amount: 30, date: today }], fixed: [], receivables: [], matches: [] });
  expect(d.map((x) => [x.module, !!x.locked])).toEqual([['agents', true], ['finance', false], ['memory', false]]);
  expect(d[1]!.acts).toMatchObject([{ kind: 'patch', values: { status: 'posted' } }]);
});

describe('centro de operaciones personalizable', () => {
  it('cada fila ocupa las doce columnas con cualquier combinación', () => {
    for (let mask = 1; mask < 2 ** HOME_BLOCKS.length; mask += 1) {
      const spans = layoutHome(HOME_BLOCKS.filter((_, i) => mask & (1 << i))).map((b) => b.span);
      let row = 0;
      for (const s of spans) { row += s; expect(row).toBeLessThanOrEqual(12); if (row === 12) row = 0; }
      expect(row).toBe(0);
    }
  });
  it('no acepta bloques repetidos ni desconocidos', () => {
    expect(preferencesSchema.safeParse({ home: ['money', 'money'] }).success).toBe(false);
    expect(preferencesSchema.safeParse({ home: ['otro'] }).success).toBe(false);
  });
});

it('calcula los periodos en el calendario, también al cambiar de año', () => {
  expect(periodOf('mes-anterior', '2026-01-10')).toMatchObject({ from: '2025-12-01', to: '2025-12-31' });
  expect(monthsOf(periodOf('12m', '2026-01-10'), null)).toHaveLength(12);
  expect(monthsOf(periodOf('todo', '2026-01-10'), '2025-11-20')).toEqual(['2025-11', '2025-12', '2026-01']);
});

it('une la página reciente con los mensajes antiguos ya cargados', () => {
  const m = (...ids: number[]) => ids.map((i) => ({ id: String(i) }));
  expect(mergeLatest({ messages: m(1, 2, 3, 4), more: true }, { messages: m(3, 4, 5), more: true })).toEqual({ messages: m(1, 2, 3, 4, 5), more: true });
  expect(mergeLatest({ messages: m(1, 2), more: false }, { messages: m(8, 9), more: true })).toEqual({ messages: m(8, 9), more: true });
});

it('un modelo solo es apto para agentes si supera todas las pruebas', () => {
  const report = (ok: string[], status: CapabilityReport['status'] = 'done'): CapabilityReport => ({ status, model: 'm', startedAt: '', updatedAt: '', results: CAPABILITY_KEYS.map((key) => ({ key, ok: ok.includes(key), detail: '', ms: 1 })) });
  expect([verdictOf(null), verdictOf(report([], 'running')), verdictOf(report(['text'])), verdictOf(report(['text', 'tools', 'results'])), verdictOf(report([...CAPABILITY_KEYS]))]).toEqual(['untested', 'untested', 'chat', 'limited', 'agents']);
});
