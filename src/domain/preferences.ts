import { z } from 'zod';
import { accessAddress } from './access';

export const HOME_BLOCKS = ['priorities', 'decisions', 'commitments', 'alerts', 'money', 'trading', 'refereeing', 'goals', 'projects', 'agents'] as const;
export type HomeBlock = (typeof HOME_BLOCKS)[number];
/** Nombre y ancho preferido de cada bloque, en doceavos. */
export const HOME_BLOCK_INFO: Record<HomeBlock, { label: string; help: string; span: number }> = {
  priorities: { label: 'Prioridades del día', help: 'Las tareas y pasos que más pesan hoy, con el motivo.', span: 6 },
  decisions: { label: 'Decisiones pendientes', help: 'Lo que está parado hasta que contestes.', span: 6 },
  commitments: { label: 'Compromisos', help: 'El día de hoy y lo próximo en la agenda.', span: 12 },
  alerts: { label: 'Avisos', help: 'Problemas y oportunidades detectados con reglas.', span: 5 },
  money: { label: 'Dinero', help: 'Patrimonio, liquidez y previsión.', span: 7 },
  trading: { label: 'Trading este mes', help: 'Resultado, riesgo y semanas recientes.', span: 5 },
  refereeing: { label: 'Arbitraje', help: 'Próximas designaciones y cobros.', span: 3 },
  goals: { label: 'Objetivos', help: 'Avance frente al plazo.', span: 4 },
  projects: { label: 'Proyectos activos', help: 'Próxima versión y errores abiertos.', span: 6 },
  agents: { label: 'Actividad de los agentes', help: 'Últimas ejecuciones.', span: 6 },
};
export const DEFAULT_HOME: HomeBlock[] = ['priorities', 'decisions', 'commitments', 'money', 'alerts', 'trading', 'refereeing', 'goals', 'projects', 'agents'];

/** Reparte los bloques en filas de doce sin dejar huecos: el último de cada fila se estira. */
export function layoutHome(blocks: readonly HomeBlock[]): { key: HomeBlock; span: number }[] {
  const out: { key: HomeBlock; span: number }[] = [];
  let used = 0;
  for (const key of blocks) {
    const { span } = HOME_BLOCK_INFO[key];
    if (used + span > 12) { out.at(-1)!.span += 12 - used; used = 0; }
    out.push({ key, span });
    used = (used + span) % 12;
  }
  if (used) out.at(-1)!.span += 12 - used;
  return out;
}

/** Avisos al móvil: qué los provoca y qué dicen. El texto nunca lleva importes, nombres ni contenido: se lee en una pantalla bloqueada. */
export const NOTICES = {
  approvals: { label: 'Decisiones que esperan tu respuesta', help: 'Un agente se ha detenido hasta que apruebes o rechaces una acción.', title: 'KIRIKI necesita tu decisión', body: 'Un agente espera tu aprobación para continuar.', url: '/bandeja', on: true },
  reports: { label: 'Informes de tus automatizaciones', help: 'Cuando termina un informe programado.', title: 'Tienes un informe nuevo', body: 'Ábrelo para leerlo.', url: '/bandeja', on: true },
  runs: { label: 'Encargos largos terminados', help: 'Cuando un agente acaba, bien o con error, algo que ha tardado más de un minuto.', title: 'Un agente ha terminado', body: 'Abre KIRIKI para ver el resultado.', url: '/asistente', on: false },
} as const;
export type Notice = keyof typeof NOTICES;
export const wants = (p: { notices?: Partial<Record<Notice, boolean>> }, k: Notice): boolean => p.notices?.[k] ?? NOTICES[k].on;

/** Preferencias guardadas por usuario. Todo es opcional: lo que falta usa su valor por defecto. */
export const preferencesSchema = z.object({
  theme: z.enum(['dark', 'light', 'system']).optional(),
  /** Bloques del centro de operaciones: el orden es el de la lista y lo que falta está oculto. */
  home: z.array(z.enum(HOME_BLOCKS)).max(HOME_BLOCKS.length).refine((x) => new Set(x).size === x.length, 'Hay bloques repetidos.').optional(),
  onboardingDone: z.boolean().optional(),
  notices: z.object({ approvals: z.boolean(), reports: z.boolean(), runs: z.boolean() }).partial().optional(),
  /** Dirección con la que se abre KIRIKI desde otros dispositivos. Solo sirve para dibujar el código QR. */
  address: z.string().max(200).refine((s) => s === '' || accessAddress(s) !== null, 'Escribe una dirección como https://equipo.red.ts.net o http://192.168.1.20:3000.').optional(),
});
export type Preferences = z.infer<typeof preferencesSchema> & {
  /** Lo pone el servidor cuando el entorno de demostración ha terminado de cargarse. */
  demoReady?: boolean;
};
