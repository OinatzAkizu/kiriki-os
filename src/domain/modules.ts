/** Módulos de la aplicación: rutas, nombres y agente de referencia. */
export const MODULES = {
  home: { label: 'Centro de operaciones', href: '/', agent: 'kiriki' },
  assistant: { label: 'Asistente', href: '/asistente', agent: 'kiriki' },
  inbox: { label: 'Bandeja', href: '/bandeja', agent: 'kiriki' },
  agents: { label: 'Agentes', href: '/agentes', agent: 'kiriki' },
  finance: { label: 'Finanzas', href: '/finanzas', agent: 'finance' },
  trading: { label: 'Trading', href: '/trading', agent: 'trading' },
  refereeing: { label: 'Arbitraje', href: '/arbitraje', agent: 'refereeing' },
  projects: { label: 'Proyectos', href: '/proyectos', agent: 'software' },
  business: { label: 'Negocios', href: '/negocios', agent: 'business' },
  calendar: { label: 'Calendario', href: '/calendario', agent: 'productivity' },
  goals: { label: 'Objetivos', href: '/objetivos', agent: 'productivity' },
  automations: { label: 'Automatizaciones', href: '/automatizaciones', agent: 'kiriki' },
  memory: { label: 'Memoria', href: '/memoria', agent: 'kiriki' },
  documents: { label: 'Documentos', href: '/documentos', agent: 'kiriki' },
  activity: { label: 'Historial', href: '/actividad', agent: 'kiriki' },
  settings: { label: 'Configuración', href: '/configuracion', agent: 'kiriki' },
} as const;
export type ModuleKey = keyof typeof MODULES;

export const AGENT_KEYS = ['kiriki', 'finance', 'trading', 'refereeing', 'software', 'business', 'productivity'] as const;
export type AgentKey = (typeof AGENT_KEYS)[number];
export const AGENT_NAMES: Record<AgentKey, string> = {
  kiriki: 'KIRIKI', finance: 'Financiero', trading: 'Trading', refereeing: 'Arbitral',
  software: 'Programación', business: 'Empresarial', productivity: 'Productividad',
};
export const isAgentKey = (k: string): k is AgentKey => (AGENT_KEYS as readonly string[]).includes(k);
export const agentName = (k: string | null | undefined): string => (k && isAgentKey(k) ? AGENT_NAMES[k] : 'Agente');
