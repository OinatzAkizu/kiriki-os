import { DataTable } from '@/components/records/table';
import { Empty, Sheetlike } from '@/components/ui/display';
import { Page } from '@/components/ui/page';
import { ENTITIES, isEntityKey } from '@/domain/entities';
import { formatDateTime } from '@/domain/time';
import { desc, eq } from 'drizzle-orm';
import { requireUser } from '@/server/auth';
import { db, t } from '@/server/db';
import { actorName, entityName, verb } from '@/server/services/activity-text';

export const metadata = { title: 'Historial' };

function hrefOf(a: typeof t.activity.$inferSelect): string | undefined {
  if (a.runId) return `/ejecuciones/${a.runId}`;
  if (a.action === 'delete' || !a.entityId) return undefined;
  if (a.entity === 'projects') return `/proyectos/${a.entityId}`;
  if (a.entity === 'reports') return `/informes/${a.entityId}`;
  if (a.entity === 'documents') return `/documentos?abrir=${a.entityId}`;
  if (!isEntityKey(a.entity) || a.entity === 'milestones') return undefined;
  const h = ENTITIES[a.entity].href;
  return `${h}${h.includes('?') ? '&' : '?'}abrir=${a.entityId}`;
}

export default async function Activity() {
  const user = await requireUser();
  const rows = await db.select().from(t.activity).where(eq(t.activity.userId, user.id)).orderBy(desc(t.activity.createdAt)).limit(1000);
  const uniq = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b, 'es')).map((x) => ({ value: x, label: x }));
  return (
    <Page title="Historial de actividad">
      <p className="max-w-[80ch] text-sm text-text-2">Cada cambio, con su autor. Lo que hace un agente enlaza con la ejecución en la que lo hizo.</p>
      <Sheetlike><DataTable label="Historial" sort={{ key: 'at', desc: true }} empty={<Empty title="Sin actividad">Los cambios que hagáis tú y los agentes quedarán aquí.</Empty>}
        filters={[{ key: 'who', label: 'Autor', options: uniq(rows.map(actorName)) }, { key: 'what', label: 'Tipo', options: uniq(rows.map((a) => entityName(a.entity))) }]}
        columns={[{ key: 'summary', label: 'Detalle' }, { key: 'action', label: 'Acción' }, { key: 'what', label: 'Tipo', minor: true }, { key: 'who', label: 'Autor' }, { key: 'at', label: 'Fecha', format: 'date' }]}
        rows={rows.map((a) => ({ id: a.id, title: a.summary, href: hrefOf(a), cells: { summary: a.summary, action: verb(a.action), what: entityName(a.entity), who: actorName(a), at: { v: a.createdAt.toISOString(), text: formatDateTime(a.createdAt, user.timezone) } } }))} /></Sheetlike>
      {rows.length === 1000 && <p className="text-xs text-text-3">Se muestran las últimas 1000 acciones. La exportación de datos las incluye todas.</p>}
    </Page>
  );
}
