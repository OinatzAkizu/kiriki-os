import { notFound } from 'next/navigation';
import { z } from 'zod';
import { RunDetail } from '@/components/agents/run-detail';
import { LinkButton } from '@/components/ui/button';
import { Page } from '@/components/ui/page';
import { requireUser } from '@/server/auth';
import { db, t } from '@/server/db';
import { and, eq } from 'drizzle-orm';
import { loadRun } from '@/server/services/runs';

export const metadata = { title: 'Ejecución' };

export default async function Run({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [run, row] = await Promise.all([loadRun(user.id, id).catch(() => null), db.query.runs.findFirst({ where: and(eq(t.runs.id, id), eq(t.runs.userId, user.id)), columns: { conversationId: true } })]);
  if (!run) notFound();
  return (
    <Page title={run.input.length > 90 ? `${run.input.slice(0, 89)}…` : run.input} back={{ href: '/agentes?vista=ejecuciones', label: 'Ejecuciones' }} actions={<>{run.parentRunId && <LinkButton href={`/ejecuciones/${run.parentRunId}`}>Ver ejecución principal</LinkButton>}{row?.conversationId && <LinkButton href={`/asistente/${row.conversationId}`}>Abrir conversación</LinkButton>}</>}>
      <RunDetail initial={run} />
    </Page>
  );
}
