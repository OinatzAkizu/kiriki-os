import { sql } from 'drizzle-orm';
import {
  bigint, boolean, customType, date, index, integer, jsonb, numeric, pgTable, primaryKey,
  text, timestamp, uniqueIndex, uuid, type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import type { Block } from '@/domain/blocks';
import type { Preferences } from '@/domain/preferences';
import type { RunState } from '@/server/agents/state';

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });
const money = (name: string) => numeric(name, { precision: 14, scale: 2, mode: 'number' });
const decimal = (name: string) => numeric(name, { precision: 24, scale: 8, mode: 'number' });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const day = (name: string) => date(name, { mode: 'string' });

// ───────────── Identidad ─────────────

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  name: text().notNull(),
  passwordHash: text('password_hash').notNull(),
  timezone: text().notNull().default('Europe/Madrid'),
  currency: text().notNull().default('EUR'),
  preferences: jsonb().$type<Preferences>().notNull().default({}),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const sessions = pgTable('sessions', {
  /** SHA-256 del token: la cookie nunca se guarda en claro. */
  id: text().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: ts('expires_at').notNull(),
  userAgent: text('user_agent'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('sessions_user').on(t.userId)]);

export const authAttempts = pgTable('auth_attempts', {
  id: uuid().primaryKey().defaultRandom(),
  key: text().notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('auth_attempts_key').on(t.key, t.createdAt)]);

const owned = () => ({
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: ts('created_at').notNull().defaultNow(),
});
const record = () => ({
  ...owned(),
  isDemo: boolean('is_demo').notNull().default(false),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

// ───────────── Finanzas ─────────────

export const accounts = pgTable('accounts', {
  ...record(),
  name: text().notNull(),
  kind: text().notNull(),
  openingBalance: money('opening_balance').notNull().default(0),
  openingDate: day('opening_date').notNull(),
  archived: boolean().notNull().default(false),
}, (t) => [index('accounts_user').on(t.userId)]);

export const transactions = pgTable('transactions', {
  ...record(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'no action' }),
  toAccountId: uuid('to_account_id').references(() => accounts.id, { onDelete: 'no action' }),
  date: day('date').notNull(),
  kind: text().notNull(),
  amount: money('amount').notNull(),
  category: text().notNull(),
  description: text(),
  /** Origen del apunte. Lo que no es "manual" se gestiona desde su módulo. */
  sourceModule: text('source_module').notNull().default('manual'),
  sourceId: uuid('source_id'),
  sourcePart: text('source_part'),
}, (t) => [
  index('transactions_user_date').on(t.userId, t.date),
  uniqueIndex('transactions_source').on(t.userId, t.sourceModule, t.sourceId, t.sourcePart),
]);

export const recurring = pgTable('recurring', {
  ...record(),
  name: text().notNull(),
  kind: text().notNull(),
  amount: money('amount').notNull(),
  category: text().notNull(),
  dayOfMonth: integer('day_of_month').notNull(),
  active: boolean().notNull().default(true),
}, (t) => [index('recurring_user').on(t.userId)]);

export const holdings = pgTable('holdings', {
  ...record(),
  name: text().notNull(),
  symbol: text(),
  kind: text().notNull(),
  quantity: decimal('quantity').notNull(),
  unitPrice: decimal('unit_price').notNull(),
  costTotal: money('cost_total'),
  priceDate: day('price_date').notNull(),
}, (t) => [index('holdings_user').on(t.userId)]);

/** Historial de valoraciones: de aquí sale la evolución patrimonial, sin inventar puntos. */
export const holdingValuations = pgTable('holding_valuations', {
  holdingId: uuid('holding_id').notNull().references(() => holdings.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  date: day('date').notNull(),
  quantity: decimal('quantity').notNull(),
  unitPrice: decimal('unit_price').notNull(),
}, (t) => [primaryKey({ columns: [t.holdingId, t.date] })]);

// ───────────── Trading ─────────────

export const trades = pgTable('trades', {
  ...record(),
  symbol: text().notNull(),
  instrument: text().notNull(),
  direction: text().notNull(),
  openedAt: ts('opened_at').notNull(),
  closedAt: ts('closed_at'),
  entryPrice: decimal('entry_price'),
  stopPrice: decimal('stop_price'),
  exitPrice: decimal('exit_price'),
  size: decimal('size'),
  riskAmount: money('risk_amount'),
  pnl: money('pnl'),
  fees: money('fees').notNull().default(0),
  setup: text(),
  followedPlan: boolean('followed_plan').notNull().default(true),
  mistakes: text().array().notNull().default(sql`'{}'::text[]`),
  notes: text(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
}, (t) => [index('trades_user_opened').on(t.userId, t.openedAt)]);

export const benchmarks = pgTable('trading_benchmarks', {
  ...record(),
  name: text().notNull(),
  winRate: numeric('win_rate', { precision: 5, scale: 2, mode: 'number' }),
  profitFactor: numeric('profit_factor', { precision: 6, scale: 2, mode: 'number' }),
  expectancyR: numeric('expectancy_r', { precision: 6, scale: 3, mode: 'number' }),
  notes: text(),
}, (t) => [index('benchmarks_user').on(t.userId)]);

// ───────────── Arbitraje ─────────────

export const matches = pgTable('matches', {
  ...record(),
  startsAt: ts('starts_at').notNull(),
  competition: text().notNull(),
  category: text(),
  homeTeam: text('home_team').notNull(),
  awayTeam: text('away_team').notNull(),
  venue: text(),
  role: text().notNull(),
  status: text().notNull().default('scheduled'),
  fee: money('fee').notNull().default(0),
  travelKm: numeric('travel_km', { precision: 8, scale: 1, mode: 'number' }),
  travelAmount: money('travel_amount').notNull().default(0),
  paidAt: day('paid_at'),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  selfRating: numeric('self_rating', { precision: 3, scale: 1, mode: 'number' }),
  assessorRating: numeric('assessor_rating', { precision: 3, scale: 1, mode: 'number' }),
  mistakes: text(),
  learnings: text(),
  notes: text(),
}, (t) => [index('matches_user_starts').on(t.userId, t.startsAt)]);

// ───────────── Proyectos, tareas y negocios ─────────────

export const projects = pgTable('projects', {
  ...record(),
  name: text().notNull(),
  kind: text().notNull(),
  status: text().notNull().default('active'),
  priority: text().notNull().default('normal'),
  description: text(),
  startDate: day('start_date'),
  dueDate: day('due_date'),
  repoUrl: text('repo_url'),
}, (t) => [index('projects_user').on(t.userId)]);

export const milestones = pgTable('milestones', {
  ...record(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  version: text(),
  status: text().notNull().default('planned'),
  dueDate: day('due_date'),
  notes: text(),
}, (t) => [index('milestones_project').on(t.projectId)]);

export const tasks = pgTable('tasks', {
  ...record(),
  title: text().notNull(),
  kind: text().notNull().default('task'),
  status: text().notNull().default('todo'),
  priority: text().notNull().default('normal'),
  dueDate: day('due_date'),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  milestoneId: uuid('milestone_id').references((): AnyPgColumn => milestones.id, { onDelete: 'set null' }),
  notes: text(),
  completedAt: ts('completed_at'),
}, (t) => [index('tasks_user_status').on(t.userId, t.status), index('tasks_project').on(t.projectId)]);

export const opportunities = pgTable('opportunities', {
  ...record(),
  name: text().notNull(),
  kind: text().notNull(),
  stage: text().notNull().default('idea'),
  contactName: text('contact_name'),
  contactInfo: text('contact_info'),
  value: money('value'),
  cost: money('cost'),
  probability: integer(),
  nextAction: text('next_action'),
  nextActionDate: day('next_action_date'),
  expectedDate: day('expected_date'),
  paidAt: day('paid_at'),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  competitors: text(),
  notes: text(),
}, (t) => [index('opportunities_user').on(t.userId)]);

// ───────────── Agenda, objetivos y hábitos ─────────────

export const events = pgTable('events', {
  ...record(),
  title: text().notNull(),
  kind: text().notNull().default('personal'),
  startsAt: ts('starts_at').notNull(),
  endsAt: ts('ends_at'),
  location: text(),
  notes: text(),
}, (t) => [index('events_user_starts').on(t.userId, t.startsAt)]);

export const goals = pgTable('goals', {
  ...record(),
  title: text().notNull(),
  area: text().notNull(),
  metric: text().notNull().default('manual'),
  startValue: money('start_value').notNull().default(0),
  target: money('target').notNull(),
  currentValue: money('current_value').notNull().default(0),
  startDate: day('start_date').notNull(),
  dueDate: day('due_date'),
  status: text().notNull().default('active'),
  priority: text().notNull().default('normal'),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  notes: text(),
}, (t) => [index('goals_user').on(t.userId)]);

export const habits = pgTable('habits', {
  ...record(),
  name: text().notNull(),
  weeklyTarget: integer('weekly_target').notNull().default(3),
  archived: boolean().notNull().default(false),
}, (t) => [index('habits_user').on(t.userId)]);

export const habitLogs = pgTable('habit_logs', {
  habitId: uuid('habit_id').notNull().references(() => habits.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  date: day('date').notNull(),
}, (t) => [primaryKey({ columns: [t.habitId, t.date] })]);

// ───────────── Documentos ─────────────

export const documents = pgTable('documents', {
  ...record(),
  name: text().notNull(),
  mime: text().notNull(),
  size: bigint({ mode: 'number' }).notNull(),
  status: text().notNull(),
  error: text(),
  textLength: integer('text_length').notNull().default(0),
}, (t) => [index('documents_user').on(t.userId)]);

export const documentBlobs = pgTable('document_blobs', {
  documentId: uuid('document_id').primaryKey().references(() => documents.id, { onDelete: 'cascade' }),
  data: bytea().notNull(),
});

export const documentChunks = pgTable('document_chunks', {
  ...owned(),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  seq: integer().notNull(),
  content: text().notNull(),
}, (t) => [
  index('document_chunks_doc').on(t.documentId, t.seq),
  index('document_chunks_fts').using('gin', sql`to_tsvector('spanish', ${t.content})`),
]);

// ───────────── Memoria ─────────────

export const memories = pgTable('memories', {
  ...record(),
  /** short: caduca · long: permanente · fact: dato estructurado clave → valor */
  kind: text().notNull(),
  category: text().notNull(),
  factKey: text('fact_key'),
  content: text().notNull(),
  /** confirmed: lo ha dicho o confirmado el usuario · unverified: propuesto por un agente */
  status: text().notNull().default('confirmed'),
  source: text().notNull().default('user'),
  sourceRunId: uuid('source_run_id'),
  /** Cita literal comprobada por código contra los mensajes del usuario. */
  evidence: text(),
  expiresAt: ts('expires_at'),
  lastUsedAt: ts('last_used_at'),
}, (t) => [
  index('memories_user').on(t.userId, t.kind),
  uniqueIndex('memories_fact').on(t.userId, t.factKey),
]);

// ───────────── Agentes y ejecuciones ─────────────

export const aiProviders = pgTable('ai_providers', {
  ...owned(),
  kind: text().notNull(),
  label: text().notNull(),
  baseUrl: text('base_url'),
  model: text().notNull(),
  effort: text(),
  encryptedKey: text('encrypted_key'),
  keyHint: text('key_hint'),
  isDefault: boolean('is_default').notNull().default(false),
  checkedAt: ts('checked_at'),
  checkError: text('check_error'),
}, (t) => [index('ai_providers_user').on(t.userId)]);

export const agentSettings = pgTable('agent_settings', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  agentKey: text('agent_key').notNull(),
  enabled: boolean().notNull().default(true),
  instructions: text(),
  providerId: uuid('provider_id').references(() => aiProviders.id, { onDelete: 'set null' }),
  permissions: jsonb().$type<Record<string, 'allow' | 'ask' | 'deny'>>().notNull().default({}),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.agentKey] })]);

export const conversations = pgTable('conversations', {
  ...owned(),
  title: text().notNull(),
  agentKey: text('agent_key').notNull(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [index('conversations_user').on(t.userId, t.updatedAt)]);

export const runs = pgTable('runs', {
  ...owned(),
  conversationId: uuid('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }),
  parentRunId: uuid('parent_run_id').references((): AnyPgColumn => runs.id, { onDelete: 'cascade' }),
  automationId: uuid('automation_id'),
  agentKey: text('agent_key').notNull(),
  trigger: text().notNull(),
  input: text().notNull(),
  status: text().notNull().default('queued'),
  output: text().notNull().default(''),
  error: text(),
  provider: text(),
  model: text(),
  inputTokens: integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  state: jsonb().$type<RunState>(),
  heartbeatAt: ts('heartbeat_at'),
  startedAt: ts('started_at'),
  finishedAt: ts('finished_at'),
}, (t) => [
  index('runs_user').on(t.userId, t.createdAt),
  index('runs_parent').on(t.parentRunId),
  index('runs_conversation').on(t.conversationId),
]);

/** Cada mensaje del usuario apunta a la ejecución que lo responde; la respuesta vive en `runs.output`. */
export const messages = pgTable('messages', {
  ...owned(),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  content: text().notNull(),
  runId: uuid('run_id').references(() => runs.id, { onDelete: 'set null' }),
  attachments: jsonb().$type<{ id: string; name: string }[]>().notNull().default([]),
}, (t) => [index('messages_conversation').on(t.conversationId, t.createdAt)]);

export const runSteps = pgTable('run_steps', {
  ...owned(),
  runId: uuid('run_id').notNull().references(() => runs.id, { onDelete: 'cascade' }),
  kind: text().notNull(),
  name: text().notNull(),
  callId: text('call_id'),
  input: jsonb().$type<unknown>(),
  summary: text(),
  blocks: jsonb().$type<Block[]>().notNull().default([]),
  childRunId: uuid('child_run_id'),
  status: text().notNull(),
  error: text(),
  finishedAt: ts('finished_at'),
}, (t) => [index('run_steps_run').on(t.runId, t.createdAt)]);

export const approvals = pgTable('approvals', {
  ...owned(),
  runId: uuid('run_id').notNull().references(() => runs.id, { onDelete: 'cascade' }),
  stepId: uuid('step_id').notNull().references(() => runSteps.id, { onDelete: 'cascade' }),
  agentKey: text('agent_key').notNull(),
  tool: text().notNull(),
  input: jsonb().$type<unknown>().notNull(),
  summary: text().notNull(),
  reason: text().notNull(),
  status: text().notNull().default('pending'),
  decidedAt: ts('decided_at'),
}, (t) => [index('approvals_user').on(t.userId, t.status)]);

// ───────────── Automatizaciones, informes y registro ─────────────

export const automations = pgTable('automations', {
  ...record(),
  name: text().notNull(),
  kind: text().notNull(),
  reportType: text('report_type'),
  agentKey: text('agent_key'),
  prompt: text(),
  frequency: text().notNull(),
  weekday: integer(),
  monthDay: integer('month_day'),
  time: text().notNull(),
  enabled: boolean().notNull().default(true),
  nextRunAt: ts('next_run_at'),
  lastRunAt: ts('last_run_at'),
  lastStatus: text('last_status'),
  lastError: text('last_error'),
}, (t) => [index('automations_due').on(t.enabled, t.nextRunAt)]);

export const reports = pgTable('reports', {
  ...owned(),
  type: text().notNull(),
  title: text().notNull(),
  summary: text().notNull(),
  blocks: jsonb().$type<Block[]>().notNull(),
  automationId: uuid('automation_id'),
  runId: uuid('run_id').references(() => runs.id, { onDelete: 'set null' }),
  readAt: ts('read_at'),
}, (t) => [index('reports_user').on(t.userId, t.createdAt)]);

export const alertDismissals = pgTable('alert_dismissals', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  key: text().notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.key] })]);

export const activity = pgTable('activity', {
  ...owned(),
  actor: text().notNull(),
  agentKey: text('agent_key'),
  runId: uuid('run_id'),
  action: text().notNull(),
  entity: text().notNull(),
  entityId: uuid('entity_id'),
  summary: text().notNull(),
}, (t) => [index('activity_user').on(t.userId, t.createdAt)]);
