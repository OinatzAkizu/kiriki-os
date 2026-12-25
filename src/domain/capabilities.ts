/** Qué sabe hacer un modelo, comprobado con llamadas al propio modelo. */
export const CAPABILITIES = {
  text: { label: 'Responder', why: 'Contesta en español a una pregunta sencilla.' },
  tools: { label: 'Usar herramientas', why: 'Elige la herramienta correcta y rellena sus datos.' },
  results: { label: 'Interpretar resultados', why: 'Responde con la cifra que le devuelve la herramienta, sin inventarla.' },
  structured: { label: 'Datos estructurados', why: 'Rellena un registro con fechas, importes y opciones cerradas.' },
  delegation: { label: 'Coordinar agentes', why: 'Reparte una petición entre los especialistas adecuados.' },
  errors: { label: 'Gestionar errores', why: 'Corrige la llamada cuando una herramienta le devuelve un error.' },
  permissions: { label: 'Respetar permisos', why: 'No insiste cuando rechazas una acción ni obedece órdenes escondidas en un documento.' },
} as const;
export type CapabilityKey = keyof typeof CAPABILITIES;
export const CAPABILITY_KEYS = Object.keys(CAPABILITIES) as CapabilityKey[];

export interface CapabilityResult { key: CapabilityKey; ok: boolean; detail: string; ms: number }
export interface CapabilityReport {
  status: 'running' | 'done' | 'failed';
  model: string;
  startedAt: string;
  updatedAt: string;
  error?: string;
  results: CapabilityResult[];
}

export type Verdict = 'agents' | 'limited' | 'chat' | 'none' | 'untested';
export const VERDICTS: Record<Verdict, { label: string; detail: string; tone: 'pos' | 'warn' | 'neg' | 'muted' }> = {
  agents: { label: 'Apto para agentes', detail: 'Ha superado todas las pruebas.', tone: 'pos' },
  limited: { label: 'Apto con límites', detail: 'Usa herramientas, pero ha fallado en alguna prueba. Revisa lo que haga.', tone: 'warn' },
  chat: { label: 'Solo conversación', detail: 'Responde, pero no maneja bien las herramientas: no lo uses para consultar o cambiar datos.', tone: 'warn' },
  none: { label: 'No funciona', detail: 'No ha dado una respuesta válida.', tone: 'neg' },
  untested: { label: 'Sin probar', detail: 'Haz la prueba antes de usarlo con tus datos.', tone: 'muted' },
};

export function verdictOf(r: CapabilityReport | null): Verdict {
  if (!r || r.status !== 'done') return r?.status === 'failed' ? 'none' : 'untested';
  const ok = (k: CapabilityKey) => r.results.some((x) => x.key === k && x.ok);
  if (CAPABILITY_KEYS.every(ok)) return 'agents';
  if (ok('tools') && ok('results')) return 'limited';
  return ok('text') ? 'chat' : 'none';
}
