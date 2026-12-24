import { MemoryReview } from '@/components/memory/review';
import { NewButton } from '@/components/records/buttons';
import { DataTable } from '@/components/records/table';
import { formValues } from '@/components/records/values';
import { Empty, Section, Sheetlike } from '@/components/ui/display';
import { Page, param, type Search } from '@/components/ui/page';
import { MEMORY_CATEGORIES, MEMORY_KINDS } from '@/domain/entities';
import { formatDateTime, relativeTime } from '@/domain/time';
import { desc, eq } from 'drizzle-orm';
import { requireUser } from '@/server/auth';
import { db, t } from '@/server/db';

export const metadata = { title: 'Memoria' };

export default async function Memory({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const state = await param(searchParams, 'estado');
  const all = await db.select().from(t.memories).where(eq(t.memories.userId, user.id)).orderBy(desc(t.memories.updatedAt));
  const now = new Date();
  const pending = all.filter((m) => m.status === 'unverified');
  const expired = (m: (typeof all)[number]) => m.expiresAt !== null && m.expiresAt < now;
  return (
    <Page title="Memoria" actions={<NewButton entity="memories" />}>
      <p className="max-w-[80ch] text-sm text-text-2">Lo que los agentes saben de ti. Solo usan como hechos los recuerdos que tú has escrito o confirmado, y puedes cambiarlos o borrarlos cuando quieras.</p>
      {pending.length > 0 && <Sheetlike><Section title="Por confirmar" note="Propuestos por un agente a partir de tus palabras"><MemoryReview items={pending.map((m) => ({ id: m.id, content: m.factKey ? `${m.factKey}: ${m.content}` : m.content, evidence: m.evidence, category: MEMORY_CATEGORIES[m.category as keyof typeof MEMORY_CATEGORIES], runId: m.sourceRunId, record: formValues('memories', m, user.timezone) }))} /></Section></Sheetlike>}
      <Sheetlike><DataTable key={state} entity="memories" label="Recuerdos" empty={<Empty title="Memoria vacía" action={<NewButton entity="memories" />}>Escribe algo que deban tener en cuenta: tu club, tus reglas de trading, cómo prefieres los informes. También pueden proponerlo ellos y tú decides.</Empty>}
        filters={[{ key: 'kind', label: 'Tipo', options: Object.entries(MEMORY_KINDS).map(([value, label]) => ({ value, label })) }, { key: 'cat', label: 'Categoría', options: Object.entries(MEMORY_CATEGORIES).map(([value, label]) => ({ value, label })) }, { key: 'status', label: 'Estado', initial: state === 'unverified' ? state : undefined, options: [{ value: 'confirmed', label: 'Confirmado' }, { value: 'unverified', label: 'Por confirmar' }] }]}
        columns={[{ key: 'content', label: 'Recuerdo' }, { key: 'kind', label: 'Tipo' }, { key: 'cat', label: 'Categoría', minor: true }, { key: 'status', label: 'Estado', minor: true }, { key: 'used', label: 'Último uso', format: 'date', minor: true }]}
        rows={all.map((m) => ({ id: m.id, title: m.factKey ?? m.content, muted: expired(m), record: formValues('memories', m, user.timezone), cells: { content: { v: m.content, text: m.factKey ? `${m.factKey}: ${m.content}` : m.content }, kind: { v: m.kind, text: MEMORY_KINDS[m.kind as keyof typeof MEMORY_KINDS], sub: m.expiresAt ? (expired(m) ? 'Caducado' : `Caduca el ${formatDateTime(m.expiresAt, user.timezone)}`) : undefined }, cat: { v: m.category, text: MEMORY_CATEGORIES[m.category as keyof typeof MEMORY_CATEGORIES] }, status: { v: m.status, text: m.status === 'confirmed' ? 'Confirmado' : 'Por confirmar', status: true, tone: m.status === 'confirmed' ? 'pos' : 'warn' }, used: { v: m.lastUsedAt?.toISOString() ?? null, text: m.lastUsedAt ? relativeTime(m.lastUsedAt, now, user.timezone) : 'Nunca' } } }))} /></Sheetlike>
      <p className="max-w-[80ch] text-xs text-text-3">Los agentes encuentran los recuerdos por sus palabras, sin distinguir tildes ni terminaciones. La búsqueda por significado llegará en una versión posterior.</p>
    </Page>
  );
}
