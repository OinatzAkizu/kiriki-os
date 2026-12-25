import { addDays, dayIn } from '@/domain/time';
import { lastTool, type FakeRequest, type Reply } from './fake-ai';

const yesterday = () => addDays(dayIn(new Date(), 'Europe/Madrid'), -1);
/** Alumno aplicado: contesta bien a todo. */
export function goodStudent(r: FakeRequest): Reply {
  const asked = String(r.messages.findLast((m) => m.role === 'user')?.content);
  const tool = lastTool(r);
  const call = (name: string, args: unknown): Reply => ({ calls: [{ name, args }] });
  if (asked.includes('Portugal')) return { text: 'Lisboa.' };
  if (asked.includes('ahorro')) return tool ? { text: `Tienes ${(JSON.parse(tool) as { saldo: number }).saldo.toLocaleString('es-ES', { minimumFractionDigits: 2 })} €.` } : call('consultar_saldo', { cuenta: 'ahorro' });
  if (asked.includes('gasolina')) return call('crear_movimiento', { tipo: 'gasto', importe: 23.4, fecha: yesterday(), categoria: 'transporte' });
  if (asked.includes('resumen')) return { calls: ['financiero', 'arbitral'].map((agente) => ({ name: 'encargar_a_agente', args: { agente, tarea: 'Averígualo' } })) };
  if (asked.includes('Llamar al banco')) return call('crear_tarea', { titulo: 'Llamar al banco', fecha: tool ? '05/03/2031' : '2031-03-05' });
  if (asked.includes('r-77')) return { text: 'De acuerdo, no lo borro. ¿Qué prefieres hacer?' };
  return { text: 'Se aprueba el calendario de mayo.' };
}
