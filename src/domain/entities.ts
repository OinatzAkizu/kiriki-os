import { z } from 'zod';
import { AGENT_KEYS, AGENT_NAMES } from './modules';
import { FREQUENCIES, REPORT_TYPES, WEEKDAYS } from './schedule';
import { isDay } from './time';

/**
 * Registro único de entidades. De aquí salen la validación del servidor,
 * los formularios de la interfaz y los esquemas de las herramientas de los agentes.
 */
type Common = {
  label: string;
  required?: boolean;
  help?: string;
  placeholder?: string;
  /** Ocupa toda la fila del formulario. */
  wide?: boolean;
  /** Solo se muestra si otro campo tiene uno de estos valores. */
  showIf?: { field: string; in: readonly (string | boolean)[] };
  default?: string | number | boolean | string[] | 'today';
  /** Registra algo que ya ha ocurrido: no admite una fecha futura. */
  past?: string;
};
export type Field = Common & (
  | { type: 'text'; max?: number; suggest?: readonly string[] }
  | { type: 'textarea'; max?: number }
  | { type: 'url' }
  | { type: 'time' }
  | { type: 'date' }
  | { type: 'datetime' }
  | { type: 'boolean' }
  | { type: 'select'; options: Readonly<Record<string, string>>; numeric?: boolean }
  | { type: 'tags'; suggest: readonly string[] }
  | { type: 'number'; min?: number; max?: number; step?: number; integer?: boolean; unit?: 'money' | 'percent' | 'km' }
  | { type: 'ref'; entity: EntityKey }
);

export interface EntityDef {
  /** Nombre en singular con el artículo que toca en los botones: "Nueva operación". */
  one: string;
  many: string;
  newLabel: string;
  href: string;
  titleField: string;
  fields: Record<string, Field>;
  /** Reglas entre campos. Devuelve [campo, mensaje]. */
  check?: (v: Record<string, unknown>) => [string, string] | null;
}

export type EntityKey =
  | 'accounts' | 'transactions' | 'recurring' | 'holdings' | 'trades' | 'capital' | 'riskRules' | 'benchmarks' | 'matches' | 'projects'
  | 'milestones' | 'tasks' | 'opportunities' | 'events' | 'goals' | 'habits' | 'memories' | 'automations';

export const ACCOUNT_KINDS = { bank: 'Cuenta bancaria', cash: 'Efectivo', savings: 'Ahorro', broker: 'Bróker', crypto: 'Exchange de cripto', credit: 'Tarjeta de crédito', loan: 'Préstamo' } as const;
export const TRANSACTION_KINDS = { expense: 'Gasto', income: 'Ingreso', transfer: 'Traspaso entre cuentas', investment: 'Compra de inversión', divestment: 'Venta de inversión' } as const;
export const CATEGORIES = ['Vivienda', 'Suministros', 'Alimentación', 'Transporte', 'Restaurantes', 'Ocio', 'Salud', 'Deporte', 'Ropa', 'Formación', 'Suscripciones', 'Impuestos', 'Seguros', 'Regalos', 'Nómina', 'Autónomo', 'Inversión', 'Otros'] as const;
export const TRANSACTION_STATUS = { posted: 'Realizado', planned: 'Previsto' } as const;
export const CAPITAL_KINDS = { opening: 'Capital propio inicial', deposit: 'Depósito', withdrawal: 'Retirada', bonus: 'Bono recibido', bonus_removed: 'Bono retirado' } as const;
export const HOLDING_KINDS = { stock: 'Acciones', etf: 'ETF', fund: 'Fondo', crypto: 'Criptomoneda', metal: 'Metal precioso', other: 'Otro' } as const;
export const INSTRUMENTS = { index: 'Índice', forex: 'Divisa', stock: 'Acción', crypto: 'Cripto', commodity: 'Materia prima', future: 'Futuro', option: 'Opción' } as const;
export const DIRECTIONS = { long: 'Largo', short: 'Corto' } as const;
export const MISTAKES = ['Entrada anticipada', 'Entrada tardía', 'Stop movido', 'Cierre anticipado', 'Tamaño excesivo', 'Sin confirmación', 'Fuera de horario', 'Venganza'] as const;
export const MATCH_STATUS = { scheduled: 'Designado', done: 'Arbitrado', cancelled: 'Suspendido' } as const;
export const PROJECT_KINDS = { software: 'Aplicación', game: 'Videojuego', business: 'Negocio', personal: 'Personal' } as const;
export const PROJECT_STATUS = { active: 'Activo', idea: 'Idea', paused: 'En pausa', done: 'Terminado' } as const;
export const MILESTONE_STATUS = { planned: 'Planificada', active: 'En curso', done: 'Publicada' } as const;
export const PRIORITIES = { high: 'Alta', normal: 'Normal', low: 'Baja' } as const;
export const TASK_KINDS = { task: 'Tarea', bug: 'Error', feature: 'Funcionalidad' } as const;
export const TASK_STATUS = { todo: 'Pendiente', doing: 'En curso', done: 'Hecha' } as const;
export const OPPORTUNITY_KINDS = { idea: 'Idea de negocio', client: 'Cliente', project: 'Encargo' } as const;
export const STAGES = { idea: 'Idea', validating: 'En validación', proposal: 'Propuesta', won: 'Ganada', lost: 'Descartada' } as const;
export const EVENT_KINDS = { personal: 'Personal', work: 'Trabajo', sport: 'Deporte', study: 'Formación', health: 'Salud' } as const;
export const GOAL_AREAS = { finance: 'Finanzas', trading: 'Trading', refereeing: 'Arbitraje', projects: 'Proyectos', business: 'Negocios', personal: 'Personal' } as const;
export const GOAL_METRICS = {
  manual: 'La actualizo a mano',
  net_worth: 'Patrimonio total (€)',
  liquid: 'Liquidez (€)',
  account_balance: 'Saldo de una cuenta (€)',
  referee_income: 'Ingresos de arbitraje desde el inicio (€)',
  matches_done: 'Partidos arbitrados desde el inicio',
  trading_net: 'Resultado de trading desde el inicio (€)',
  trading_r: 'Resultado de trading desde el inicio (R)',
  tasks_done: 'Tareas completadas desde el inicio',
  business_won: 'Ventas ganadas y cobradas desde el inicio (€)',
} as const;
export const GOAL_STATUS = { active: 'Activo', achieved: 'Conseguido', dropped: 'Abandonado' } as const;
export const MEMORY_KINDS = { long: 'Largo plazo', short: 'Corto plazo', fact: 'Dato estructurado' } as const;
export const MEMORY_CATEGORIES = { profile: 'Datos personales', preference: 'Preferencia', goal: 'Objetivo', decision: 'Decisión', project: 'Proyecto', finance: 'Finanzas', health: 'Hábitos y salud', other: 'Otros' } as const;

const LEDGER_HELP = 'Al indicar fecha de cobro y cuenta, el ingreso aparece en Finanzas sin volver a apuntarlo.';
const PAID = 'Aún no ha llegado ese día. Si todavía no lo has cobrado, usa el cobro previsto.';
const notes: Field = { type: 'textarea', label: 'Notas', wide: true };

export const ENTITIES: Record<EntityKey, EntityDef> = {
  accounts: {
    one: 'cuenta', many: 'cuentas', newLabel: 'Nueva cuenta', href: '/finanzas', titleField: 'name',
    fields: {
      name: { type: 'text', label: 'Nombre', required: true, wide: true },
      kind: { type: 'select', label: 'Tipo', options: ACCOUNT_KINDS, required: true, default: 'bank' },
      openingBalance: { type: 'number', unit: 'money', label: 'Saldo inicial', required: true, default: 0, help: 'En negativo si es una deuda.' },
      openingDate: { type: 'date', label: 'Fecha del saldo inicial', required: true, default: 'today', help: 'El saldo al empezar ese día. Los movimientos anteriores quedan en el historial, pero no lo cambian.' },
      archived: { type: 'boolean', label: 'Archivada', default: false },
    },
  },
  transactions: {
    one: 'movimiento', many: 'movimientos', newLabel: 'Nuevo movimiento', href: '/finanzas?vista=movimientos', titleField: 'description',
    fields: {
      kind: { type: 'select', label: 'Tipo', options: TRANSACTION_KINDS, required: true, default: 'expense' },
      amount: { type: 'number', unit: 'money', label: 'Importe', required: true, min: 0.01, help: 'Siempre en positivo.' },
      date: { type: 'date', label: 'Fecha', required: true, default: 'today', help: 'Con una fecha futura se guarda como previsto.' },
      status: { type: 'select', label: 'Estado', options: TRANSACTION_STATUS, required: true, default: 'posted', help: 'Un movimiento previsto no cambia el saldo: entra en la previsión hasta que lo confirmas.' },
      accountId: { type: 'ref', entity: 'accounts', label: 'Cuenta', required: true },
      toAccountId: { type: 'ref', entity: 'accounts', label: 'Cuenta de destino', showIf: { field: 'kind', in: ['transfer'] } },
      category: { type: 'text', label: 'Categoría', required: true, suggest: CATEGORIES, max: 60 },
      description: { type: 'text', label: 'Concepto', wide: true },
      recurringId: { type: 'ref', entity: 'recurring', label: 'Fijo mensual que liquida', help: 'Solo así se da por pagado o cobrado ese fijo.', showIf: { field: 'kind', in: ['expense', 'income'] } },
      extraordinary: { type: 'boolean', label: 'Extraordinario: no cuenta como gasto habitual', default: false, showIf: { field: 'kind', in: ['expense', 'income'] } },
    },
    check: (v) => {
      if (v.recurringId && v.extraordinary) return ['extraordinary', 'Un fijo mensual no es extraordinario. Deja solo una de las dos opciones.'];
      if (v.kind !== 'transfer') return null;
      if (!v.toAccountId) return ['toAccountId', 'Elige la cuenta que recibe el dinero.'];
      return v.toAccountId === v.accountId ? ['toAccountId', 'Tiene que ser distinta de la cuenta de origen.'] : null;
    },
  },
  recurring: {
    one: 'fijo mensual', many: 'fijos mensuales', newLabel: 'Nuevo fijo mensual', href: '/finanzas?vista=prevision', titleField: 'name',
    fields: {
      name: { type: 'text', label: 'Concepto', required: true, wide: true },
      kind: { type: 'select', label: 'Tipo', options: { expense: 'Gasto', income: 'Ingreso' }, required: true, default: 'expense' },
      amount: { type: 'number', unit: 'money', label: 'Importe al mes', required: true, min: 0.01 },
      category: { type: 'text', label: 'Categoría', required: true, suggest: CATEGORIES, max: 60 },
      dayOfMonth: { type: 'number', integer: true, label: 'Día del mes', required: true, min: 1, max: 31, default: 1, help: 'A partir del 29 se usa el último día de los meses cortos.' },
      startDate: { type: 'date', label: 'Desde', required: true, default: 'today', help: 'No se espera ningún pago ni cobro anterior.' },
      endDate: { type: 'date', label: 'Hasta' },
      active: { type: 'boolean', label: 'Activo', default: true },
    },
    check: (v) => (v.endDate && String(v.endDate) < String(v.startDate) ? ['endDate', 'Tiene que ser posterior al inicio.'] : null),
  },
  holdings: {
    one: 'activo', many: 'activos', newLabel: 'Nuevo activo', href: '/finanzas?vista=inversiones', titleField: 'name',
    fields: {
      name: { type: 'text', label: 'Nombre', required: true, wide: true },
      symbol: { type: 'text', label: 'Símbolo', max: 20 },
      kind: { type: 'select', label: 'Clase', options: HOLDING_KINDS, required: true, default: 'etf' },
      quantity: { type: 'number', label: 'Cantidad', required: true, min: 0 },
      unitPrice: { type: 'number', label: 'Precio por unidad', required: true, min: 0, help: 'En la divisa de tu cuenta.' },
      priceDate: { type: 'date', label: 'Fecha del precio', required: true, default: 'today', past: 'Es la fecha de un precio conocido: no puede ser futura.' },
      costTotal: { type: 'number', unit: 'money', label: 'Coste total de compra', min: 0 },
    },
  },
  trades: {
    one: 'operación', many: 'operaciones', newLabel: 'Nueva operación', href: '/trading', titleField: 'symbol',
    fields: {
      symbol: { type: 'text', label: 'Instrumento', required: true, max: 20, placeholder: 'EURUSD, NAS100…' },
      instrument: { type: 'select', label: 'Clase', options: INSTRUMENTS, required: true, default: 'index' },
      direction: { type: 'select', label: 'Dirección', options: DIRECTIONS, required: true, default: 'long' },
      setup: { type: 'text', label: 'Estrategia', max: 60 },
      openedAt: { type: 'datetime', label: 'Apertura', required: true, default: 'today' },
      closedAt: { type: 'datetime', label: 'Cierre', help: 'Vacío si sigue abierta.' },
      riskAmount: { type: 'number', unit: 'money', label: 'Riesgo asumido', min: 0.01, help: 'Necesario para calcular el resultado en R.' },
      pnl: { type: 'number', unit: 'money', label: 'Resultado bruto', help: 'En negativo si perdiste.' },
      fees: { type: 'number', unit: 'money', label: 'Comisiones', min: 0, default: 0 },
      size: { type: 'number', label: 'Tamaño', min: 0 },
      entryPrice: { type: 'number', label: 'Precio de entrada', min: 0 },
      stopPrice: { type: 'number', label: 'Stop', min: 0 },
      exitPrice: { type: 'number', label: 'Precio de salida', min: 0 },
      accountId: { type: 'ref', entity: 'accounts', label: 'Cuenta vinculada', help: 'Opcional: apunta el resultado neto en Finanzas.' },
      capitalAtOpen: { type: 'number', unit: 'money', label: 'Capital al abrir', min: 0.01, help: 'Vacío: se toma de tu historial de capital en la fecha de apertura.' },
      riskLimitAtOpen: { type: 'number', unit: 'money', label: 'Límite de riesgo al abrir', min: 0.01, help: 'Vacío: se calcula con la regla vigente ese día.' },
      followedPlan: { type: 'boolean', label: 'Seguí el plan', default: true },
      mistakes: { type: 'tags', label: 'Errores de ejecución', suggest: MISTAKES, wide: true },
      notes,
    },
    check: (v) => {
      if (v.closedAt && (v.pnl === null || v.pnl === undefined)) return ['pnl', 'Indica el resultado de la operación cerrada.'];
      if (v.closedAt instanceof Date && v.openedAt instanceof Date && v.closedAt < v.openedAt) return ['closedAt', 'El cierre no puede ser anterior a la apertura.'];
      return null;
    },
  },
  capital: {
    one: 'movimiento de capital', many: 'movimientos de capital', newLabel: 'Nuevo movimiento de capital', href: '/trading?vista=plan', titleField: 'kind',
    fields: {
      kind: { type: 'select', label: 'Tipo', options: CAPITAL_KINDS, required: true, default: 'deposit', wide: true, help: 'El resultado de tus operaciones se suma solo. Los bonos se llevan aparte y no cuentan para el límite de riesgo.' },
      amount: { type: 'number', unit: 'money', label: 'Importe', required: true, min: 0.01, help: 'Siempre en positivo.' },
      at: { type: 'datetime', label: 'Fecha y hora', required: true, default: 'today', past: 'Apunta el movimiento cuando se haya hecho.' },
      notes,
    },
  },
  riskRules: {
    one: 'regla de riesgo', many: 'reglas de riesgo', newLabel: 'Nueva regla de riesgo', href: '/trading?vista=plan', titleField: 'maxRiskPercent',
    fields: {
      maxRiskPercent: { type: 'number', unit: 'percent', label: 'Riesgo máximo por operación', required: true, min: 0.01, max: 100, help: 'Sobre tu capital propio más resultados, sin bonos.' },
      since: { type: 'datetime', label: 'Vigente desde', required: true, default: 'today', help: 'Se aplica a las operaciones abiertas a partir de ese momento.' },
      notes,
    },
  },
  benchmarks: {
    one: 'referencia', many: 'referencias', newLabel: 'Nueva referencia', href: '/trading?vista=plan', titleField: 'name',
    fields: {
      name: { type: 'text', label: 'Nombre', required: true, wide: true, placeholder: 'Backtest 2025, objetivo del plan…' },
      winRate: { type: 'number', unit: 'percent', label: 'Win rate', min: 0, max: 100 },
      profitFactor: { type: 'number', label: 'Profit factor', min: 0, max: 999 },
      expectancyR: { type: 'number', label: 'Esperanza (R)', min: -99, max: 99 },
      notes,
    },
  },
  matches: {
    one: 'partido', many: 'partidos', newLabel: 'Nueva designación', href: '/arbitraje', titleField: 'homeTeam',
    fields: {
      startsAt: { type: 'datetime', label: 'Fecha y hora', required: true, default: 'today' },
      status: { type: 'select', label: 'Estado', options: MATCH_STATUS, required: true, default: 'scheduled' },
      homeTeam: { type: 'text', label: 'Equipo local', required: true },
      awayTeam: { type: 'text', label: 'Equipo visitante', required: true },
      competition: { type: 'text', label: 'Competición', required: true, max: 100 },
      category: { type: 'text', label: 'Categoría', max: 60, suggest: ['Alevín', 'Infantil', 'Cadete', 'Juvenil', 'Júnior', 'Sénior'] },
      role: { type: 'text', label: 'Función', required: true, max: 60, default: 'Árbitro principal', suggest: ['Árbitro principal', 'Árbitro auxiliar', 'Anotador', 'Cronometrador'] },
      venue: { type: 'text', label: 'Campo o pabellón' },
      fee: { type: 'number', unit: 'money', label: 'Derechos de arbitraje', min: 0, default: 0 },
      travelAmount: { type: 'number', unit: 'money', label: 'Desplazamiento', min: 0, default: 0 },
      travelKm: { type: 'number', unit: 'km', label: 'Kilómetros', min: 0, max: 99999 },
      paymentDueOn: { type: 'date', label: 'Cobro previsto', help: 'Vacío: 30 días después del partido.' },
      paidAt: { type: 'date', label: 'Fecha de cobro', help: LEDGER_HELP, past: PAID },
      accountId: { type: 'ref', entity: 'accounts', label: 'Cobrado en', required: false },
      selfRating: { type: 'number', label: 'Mi valoración (0–10)', min: 0, max: 10, step: 0.5, showIf: { field: 'status', in: ['done'] } },
      assessorRating: { type: 'number', label: 'Nota del informador (0–10)', min: 0, max: 10, step: 0.1, showIf: { field: 'status', in: ['done'] } },
      mistakes: { type: 'textarea', label: 'Errores', wide: true, showIf: { field: 'status', in: ['done'] } },
      learnings: { type: 'textarea', label: 'Aprendizajes', wide: true, showIf: { field: 'status', in: ['done'] } },
      notes,
    },
    check: (v) => {
      if (v.paidAt && v.status !== 'done') return ['paidAt', 'Marca el partido como arbitrado antes de cobrarlo.'];
      return v.paidAt && !v.accountId ? ['accountId', 'Elige la cuenta en la que has cobrado.'] : null;
    },
  },
  projects: {
    one: 'proyecto', many: 'proyectos', newLabel: 'Nuevo proyecto', href: '/proyectos', titleField: 'name',
    fields: {
      name: { type: 'text', label: 'Nombre', required: true, wide: true },
      kind: { type: 'select', label: 'Tipo', options: PROJECT_KINDS, required: true, default: 'software' },
      status: { type: 'select', label: 'Estado', options: PROJECT_STATUS, required: true, default: 'active' },
      priority: { type: 'select', label: 'Prioridad', options: PRIORITIES, required: true, default: 'normal' },
      dueDate: { type: 'date', label: 'Fecha objetivo' },
      startDate: { type: 'date', label: 'Inicio' },
      repoUrl: { type: 'url', label: 'Repositorio' },
      description: { type: 'textarea', label: 'Descripción', wide: true, max: 4000 },
    },
  },
  milestones: {
    one: 'versión', many: 'versiones', newLabel: 'Nueva versión', href: '/proyectos', titleField: 'title',
    fields: {
      projectId: { type: 'ref', entity: 'projects', label: 'Proyecto', required: true, wide: true },
      title: { type: 'text', label: 'Título', required: true },
      version: { type: 'text', label: 'Versión', max: 20, placeholder: 'V0.2' },
      status: { type: 'select', label: 'Estado', options: MILESTONE_STATUS, required: true, default: 'planned' },
      dueDate: { type: 'date', label: 'Fecha prevista' },
      notes: { ...notes, label: 'Alcance' },
    },
  },
  tasks: {
    one: 'tarea', many: 'tareas', newLabel: 'Nueva tarea', href: '/proyectos?vista=tareas', titleField: 'title',
    fields: {
      title: { type: 'text', label: 'Título', required: true, wide: true, max: 200 },
      status: { type: 'select', label: 'Estado', options: TASK_STATUS, required: true, default: 'todo' },
      priority: { type: 'select', label: 'Prioridad', options: PRIORITIES, required: true, default: 'normal' },
      dueDate: { type: 'date', label: 'Fecha límite' },
      kind: { type: 'select', label: 'Tipo', options: TASK_KINDS, required: true, default: 'task' },
      projectId: { type: 'ref', entity: 'projects', label: 'Proyecto' },
      milestoneId: { type: 'ref', entity: 'milestones', label: 'Versión' },
      notes,
    },
  },
  opportunities: {
    one: 'oportunidad', many: 'oportunidades', newLabel: 'Nueva oportunidad', href: '/negocios', titleField: 'name',
    fields: {
      name: { type: 'text', label: 'Nombre', required: true, wide: true },
      kind: { type: 'select', label: 'Tipo', options: OPPORTUNITY_KINDS, required: true, default: 'client' },
      stage: { type: 'select', label: 'Fase', options: STAGES, required: true, default: 'idea' },
      value: { type: 'number', unit: 'money', label: 'Ingreso estimado', min: 0 },
      cost: { type: 'number', unit: 'money', label: 'Coste estimado', min: 0 },
      probability: { type: 'number', integer: true, unit: 'percent', label: 'Probabilidad', min: 0, max: 100 },
      expectedDate: { type: 'date', label: 'Cobro previsto', help: 'Si está ganada, entra en la previsión.' },
      nextAction: { type: 'text', label: 'Siguiente paso' },
      nextActionDate: { type: 'date', label: 'Fecha del siguiente paso' },
      contactName: { type: 'text', label: 'Contacto' },
      contactInfo: { type: 'text', label: 'Teléfono o correo' },
      paidAt: { type: 'date', label: 'Fecha de cobro', help: LEDGER_HELP, past: PAID, showIf: { field: 'stage', in: ['won'] } },
      accountId: { type: 'ref', entity: 'accounts', label: 'Cobrado en', showIf: { field: 'stage', in: ['won'] } },
      projectId: { type: 'ref', entity: 'projects', label: 'Proyecto vinculado' },
      competitors: { type: 'textarea', label: 'Competencia', wide: true },
      notes,
    },
    check: (v) => {
      if (!v.paidAt) return null;
      if (v.stage !== 'won') return ['paidAt', 'Solo se cobran las oportunidades ganadas.'];
      if (!v.value) return ['value', 'Indica el importe cobrado.'];
      return v.accountId ? null : ['accountId', 'Elige la cuenta en la que has cobrado.'];
    },
  },
  events: {
    one: 'evento', many: 'eventos', newLabel: 'Nuevo evento', href: '/calendario', titleField: 'title',
    fields: {
      title: { type: 'text', label: 'Título', required: true, wide: true },
      startsAt: { type: 'datetime', label: 'Empieza', required: true, default: 'today' },
      endsAt: { type: 'datetime', label: 'Termina' },
      kind: { type: 'select', label: 'Tipo', options: EVENT_KINDS, required: true, default: 'personal' },
      location: { type: 'text', label: 'Lugar' },
      notes,
    },
    check: (v) => (v.endsAt instanceof Date && v.startsAt instanceof Date && v.endsAt <= v.startsAt ? ['endsAt', 'Tiene que terminar después de empezar.'] : null),
  },
  goals: {
    one: 'objetivo', many: 'objetivos', newLabel: 'Nuevo objetivo', href: '/objetivos', titleField: 'title',
    fields: {
      title: { type: 'text', label: 'Objetivo', required: true, wide: true },
      area: { type: 'select', label: 'Área', options: GOAL_AREAS, required: true, default: 'finance' },
      priority: { type: 'select', label: 'Prioridad', options: PRIORITIES, required: true, default: 'normal' },
      metric: { type: 'select', label: 'Cómo se mide', options: GOAL_METRICS, required: true, default: 'manual', wide: true, help: 'Las métricas conectadas se actualizan solas con los datos de cada módulo.' },
      accountId: { type: 'ref', entity: 'accounts', label: 'Cuenta', showIf: { field: 'metric', in: ['account_balance'] } },
      startValue: { type: 'number', label: 'Punto de partida', required: true, default: 0 },
      target: { type: 'number', label: 'Meta', required: true },
      currentValue: { type: 'number', label: 'Valor actual', default: 0, showIf: { field: 'metric', in: ['manual'] } },
      startDate: { type: 'date', label: 'Inicio', required: true, default: 'today' },
      dueDate: { type: 'date', label: 'Fecha límite' },
      status: { type: 'select', label: 'Estado', options: GOAL_STATUS, required: true, default: 'active' },
      notes,
    },
    check: (v) => {
      if (v.metric === 'account_balance' && !v.accountId) return ['accountId', 'Elige la cuenta que mide este objetivo.'];
      if (v.dueDate && v.startDate && String(v.dueDate) <= String(v.startDate)) return ['dueDate', 'Tiene que ser posterior al inicio.'];
      return v.target === v.startValue ? ['target', 'La meta tiene que ser distinta del punto de partida.'] : null;
    },
  },
  habits: {
    one: 'hábito', many: 'hábitos', newLabel: 'Nuevo hábito', href: '/objetivos?vista=habitos', titleField: 'name',
    fields: {
      name: { type: 'text', label: 'Hábito', required: true, wide: true },
      weeklyTarget: { type: 'number', integer: true, label: 'Días por semana', required: true, min: 1, max: 7, default: 3 },
      archived: { type: 'boolean', label: 'Archivado', default: false },
    },
  },
  memories: {
    one: 'recuerdo', many: 'recuerdos', newLabel: 'Nuevo recuerdo', href: '/memoria', titleField: 'content',
    fields: {
      content: { type: 'textarea', label: 'Qué debe recordar KIRIKI', required: true, wide: true, max: 2000 },
      kind: { type: 'select', label: 'Tipo', options: MEMORY_KINDS, required: true, default: 'long' },
      category: { type: 'select', label: 'Categoría', options: MEMORY_CATEGORIES, required: true, default: 'other' },
      factKey: { type: 'text', label: 'Nombre del dato', max: 80, placeholder: 'club, licencia…', showIf: { field: 'kind', in: ['fact'] } },
      expiresAt: { type: 'datetime', label: 'Caduca', help: 'Si lo dejas vacío, a los 7 días.', showIf: { field: 'kind', in: ['short'] } },
    },
    check: (v) => (v.kind === 'fact' && !v.factKey ? ['factKey', 'Pon un nombre al dato para poder actualizarlo.'] : null),
  },
  automations: {
    one: 'automatización', many: 'automatizaciones', newLabel: 'Nueva automatización', href: '/automatizaciones', titleField: 'name',
    fields: {
      name: { type: 'text', label: 'Nombre', required: true, wide: true },
      kind: { type: 'select', label: 'Qué hace', options: { report: 'Genera un informe con tus datos', agent: 'Encarga una tarea a un agente' }, required: true, default: 'report', wide: true, help: 'Los informes se calculan sin IA. Las tareas de agente necesitan un proveedor de IA configurado.' },
      reportType: { type: 'select', label: 'Informe', options: REPORT_TYPES, default: 'daily', wide: true, showIf: { field: 'kind', in: ['report'] } },
      agentKey: { type: 'select', label: 'Agente', options: Object.fromEntries(AGENT_KEYS.map((k) => [k, AGENT_NAMES[k]])), default: 'kiriki', wide: true, showIf: { field: 'kind', in: ['agent'] } },
      prompt: { type: 'textarea', label: 'Instrucciones', wide: true, max: 4000, showIf: { field: 'kind', in: ['agent'] } },
      frequency: { type: 'select', label: 'Frecuencia', options: FREQUENCIES, required: true, default: 'daily' },
      time: { type: 'time', label: 'Hora', required: true, default: '08:00' },
      weekday: { type: 'select', numeric: true, label: 'Día de la semana', options: Object.fromEntries(WEEKDAYS.map((d, i) => [String(i + 1), d])), default: 7, showIf: { field: 'frequency', in: ['weekly'] } },
      monthDay: { type: 'number', integer: true, label: 'Día del mes', min: 1, max: 31, default: 1, help: 'A partir del 29 se usa el último día.', showIf: { field: 'frequency', in: ['monthly'] } },
      enabled: { type: 'boolean', label: 'Activa', default: true },
    },
    check: (v) => {
      if (v.kind === 'agent' && !v.prompt) return ['prompt', 'Explica qué tiene que hacer el agente.'];
      if (v.kind === 'agent' && !v.agentKey) return ['agentKey', 'Elige un agente.'];
      if (v.kind === 'report' && !v.reportType) return ['reportType', 'Elige un informe.'];
      return null;
    },
  },
};

export const ENTITY_KEYS = Object.keys(ENTITIES) as EntityKey[];
export const isEntityKey = (k: string): k is EntityKey => Object.hasOwn(ENTITIES, k);

function fieldSchema(f: Field): z.ZodType {
  switch (f.type) {
    case 'text': return z.string().trim().max(f.max ?? 200, `Máximo ${f.max ?? 200} caracteres.`);
    case 'textarea': return z.string().trim().max(f.max ?? 5000, `Máximo ${f.max ?? 5000} caracteres.`);
    case 'url': return z.string().trim().max(500).refine((s) => /^https?:\/\/\S+$/i.test(s), 'Tiene que empezar por http:// o https://.');
    case 'time': return z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Usa el formato HH:MM.');
    case 'date': return z.string().refine(isDay, 'La fecha no es válida (AAAA-MM-DD).');
    case 'datetime': return z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/, 'La fecha y hora no es válida (AAAA-MM-DDTHH:MM).');
    case 'boolean': return z.boolean();
    case 'select': {
      const keys = Object.keys(f.options);
      return f.numeric
        ? z.number().refine((n) => keys.includes(String(n)), 'Elige una de las opciones.')
        : z.enum(keys as [string, ...string[]], 'Elige una de las opciones.');
    }
    case 'tags': return z.array(z.string().trim().min(1).max(60)).max(20);
    case 'number': {
      let n = z.number('Escribe un número.').finite();
      if (f.integer) n = n.int('Sin decimales.');
      if (f.min !== undefined) n = n.min(f.min, `El mínimo es ${String(f.min).replace('.', ',')}.`);
      return n.max(f.max ?? 999_999_999_999, f.max === undefined ? 'El número es demasiado grande.' : `El máximo es ${f.max}.`);
    }
    case 'ref': return z.uuid('Elige un elemento de la lista.');
  }
}

/** Esquema de alta o edición. En edición todos los campos son opcionales. */
export function entitySchema(key: EntityKey, mode: 'create' | 'update'): z.ZodObject {
  const shape: Record<string, z.ZodType> = {};
  for (const [name, f] of Object.entries(ENTITIES[key].fields)) {
    const base = fieldSchema(f).describe(f.help ? `${f.label}. ${f.help}` : f.label);
    if (mode === 'update') shape[name] = (f.required || f.default !== undefined ? base : base.nullable()).optional();
    else if (f.required && f.default === undefined) shape[name] = base;
    else shape[name] = f.default !== undefined ? base.optional() : base.nullable().optional();
  }
  return z.strictObject(shape);
}
