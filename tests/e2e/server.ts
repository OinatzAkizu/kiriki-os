import { spawn } from 'node:child_process';
import { goodStudent } from '../support/exam';
import { fakeAi, lastTool, type FakeRequest, type Reply } from '../support/fake-ai';
import setup from '../global-setup';

/**
 * Levanta la aplicación compilada contra una base de datos vacía y una IA de prueba con guion.
 * La IA es ficticia a propósito: comprueba el recorrido, no la calidad de las respuestas.
 */
process.env.TEST_DATABASE_URL ??= 'postgres://kiriki:kiriki@localhost:5432/kiriki_e2e_test';
await setup();

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
await fakeAi(async (r: FakeRequest): Promise<Reply> => {
  const system = String(r.messages[0]?.content ?? '');
  const asked = String(r.messages.findLast((m) => m.role === 'user')?.content ?? '');
  const tool = lastTool(r);
  const has = (name: string) => r.tools?.some((x) => x.function.name === name);
  await wait(250);
  if (system.startsWith('Eres el asistente personal del usuario')) return goodStudent(r);
  if (/despacio/i.test(asked)) return { text: 'Esto lleva su tiempo. '.repeat(200), delay: 60 };
  if (/crea.*tarea/i.test(asked)) return tool ? { text: 'He creado la tarea «Llamar al club» para mañana.' } : { calls: [{ name: 'create_task', args: { title: 'Llamar al club' } }] };
  if (/elimina/i.test(asked) && has('find_records')) {
    if (!tool) return { text: 'Busco la tarea.', calls: [{ name: 'find_records', args: { query: 'Llamar al club' } }] };
    const id = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(tool)?.[0];
    return id && !/ERROR|eliminad|rechaz/i.test(tool) ? { calls: [{ name: 'delete_record', args: { entity: 'tasks', id } }] } : { text: 'Listo.' };
  }
  if (system.startsWith('Eres KIRIKI') && /plan|semana/i.test(asked)) {
    return tool ? { text: 'Esta semana conviene **cobrar los partidos pendientes** y cerrar la versión en curso.\n\n1. Reclama los cobros atrasados.\n2. Reduce el riesgo por operación.\n3. Reserva dos tardes para el proyecto.' }
      : { text: 'Consulto a los especialistas.', calls: [{ name: 'delegate', args: { agent: 'finance', task: 'Resume mi situación financiera del mes' } }, { name: 'delegate', args: { agent: 'trading', task: 'Resume mis resultados de trading' } }, { name: 'delegate', args: { agent: 'refereeing', task: 'Resume partidos y cobros' } }] };
  }
  for (const n of ['finance_overview', 'trading_stats', 'referee_overview']) if (has(n) && !system.startsWith('Eres KIRIKI')) return tool ? { text: 'Datos revisados.' } : { calls: [{ name: n, args: {} }] };
  return { text: 'Entendido. ¿En qué más te ayudo?' };
}, 4010);

const next = spawn('node_modules/.bin/next', ['start', '-p', '3100'], { stdio: 'inherit', env: { ...process.env, KIRIKI_INLINE_WORKER: 'true' } });
for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, () => { next.kill(); process.exit(0); });
