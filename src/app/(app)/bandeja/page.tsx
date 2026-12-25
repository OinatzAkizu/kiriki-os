import Link from 'next/link';
import { ApprovalCard } from '@/components/chat/run';
import { InsightList } from '@/components/dashboard/widgets';
import { MemoryReview } from '@/components/memory/review';
import { formValues } from '@/components/records/values';
import { Empty, Section, Sheetlike } from '@/components/ui/display';
import { Page } from '@/components/ui/page';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { relativeTime } from '@/domain/time';
import { requireUser } from '@/server/auth';
import { ctxOf } from '@/server/context';
import { db, t } from '@/server/db';
import { loadInsights } from '@/server/services/insights';
import { pendingApprovals } from '@/server/services/runs';

export const metadata = { title: 'Bandeja' };

/** Todo lo que espera una respuesta, en un solo sitio. Cada cosa se resuelve aquí o enlaza a su origen. */
export default async function Inbox() {
  const user = await requireUser();
  const [approvals, insights, memories, reports] = await Promise.all([
    pendingApprovals(user.id), loadInsights(ctxOf(user)),
    db.select().from(t.memories).where(and(eq(t.memories.userId, user.id), eq(t.memories.status, 'unverified'))).orderBy(desc(t.memories.createdAt)).limit(20),
    db.select({ id: t.reports.id, title: t.reports.title, summary: t.reports.summary, createdAt: t.reports.createdAt }).from(t.reports).where(and(eq(t.reports.userId, user.id), isNull(t.reports.readAt))).orderBy(desc(t.reports.createdAt)).limit(5),
  ]);
  // Permisos y recuerdos tienen aquí su propio control: no se repiten como pregunta.
  const questions = insights.filter((i) => i.decision && i.module !== 'agents' && i.module !== 'memory');
  const alerts = insights.filter((i) => !i.decision);
  const now = new Date();
  const nothing = !approvals.length && !questions.length && !memories.length;
  return (
    <Page title="Bandeja">
      {nothing && <Sheetlike><Empty title="Nada espera tu respuesta">Aquí llegan los permisos que pide un agente, los pagos y cobros por confirmar, los partidos por cerrar y los recuerdos propuestos.</Empty></Sheetlike>}
      {approvals.length > 0 && <section aria-labelledby="permisos"><h2 id="permisos" className="mb-2 text-sm">Permisos</h2><ul className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">{approvals.map((a) => <li key={a.id}><ApprovalCard a={a} /><Link href={`/ejecuciones/${a.runId}`} className="mt-1 inline-block text-xs text-text-2 underline underline-offset-2">Ver qué estaba haciendo</Link></li>)}</ul></section>}
      {questions.length > 0 && <Sheetlike><Section title="Por confirmar" note="KIRIKI no da por hecho lo que no consta"><InsightList insights={questions} max={12} /></Section></Sheetlike>}
      {memories.length > 0 && <Sheetlike><Section title="Recuerdos propuestos" href="/memoria" note="Hasta que los confirmes no cuentan como hechos"><MemoryReview items={memories.map((m) => ({ id: m.id, content: m.factKey ? `${m.factKey}: ${m.content}` : m.content, evidence: m.evidence, runId: m.sourceRunId, record: formValues('memories', m, user.timezone) }))} /></Section></Sheetlike>}
      {(alerts.length > 0 || reports.length > 0) && <Sheetlike className="hairline-grid lg:grid-cols-2">
        <Section title="Avisos" note="No bloquean nada, pero conviene verlos" className={reports.length ? undefined : 'lg:col-span-2'}><InsightList insights={alerts} max={8} /></Section>
        {reports.length > 0 && <Section title="Informes sin leer" href="/automatizaciones?vista=informes"><ul className="divide-y divide-line">{reports.map((r) => <li key={r.id}><Link href={`/informes/${r.id}`} className="block py-2 hover:text-mark"><span className="flex gap-3 text-sm"><span className="min-w-0 flex-1 truncate">{r.title}</span><span className="text-xs text-text-3">{relativeTime(r.createdAt, now, user.timezone)}</span></span><span className="line-clamp-2 text-xs text-text-2">{r.summary}</span></Link></li>)}</ul></Section>}
      </Sheetlike>}
    </Page>
  );
}
