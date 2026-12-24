import { notFound } from 'next/navigation';
import { z } from 'zod';
import { DeleteReport } from '@/components/automations/controls';
import { BlockView } from '@/components/blocks';
import { Markdown } from '@/components/chat/markdown';
import { Page } from '@/components/ui/page';
import { formatDateTime } from '@/domain/time';
import { requireUser } from '@/server/auth';
import { openReport } from '@/server/services/reports';

export const metadata = { title: 'Informe' };

export default async function Report({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const r = z.uuid().safeParse(id).success ? await openReport(user.id, id).catch(() => null) : null;
  if (!r) notFound();
  return (
    <Page title={r.title} back={{ href: '/automatizaciones?vista=informes', label: 'Informes' }} actions={<DeleteReport id={r.id} />}>
      <p className="text-xs text-text-3">{formatDateTime(r.createdAt, user.timezone)}. {r.type === 'agent' ? 'Redactado por un agente de IA: revisa sus conclusiones.' : 'Calculado con tus datos, sin IA.'}</p>
      <Markdown text={r.summary} />
      <div className="grid items-start gap-4 lg:grid-cols-2">{r.blocks.map((b, i) => <div key={i} className={b.type === 'line' || (b.type === 'table' && b.columns.length > 4) || b.type === 'metrics' ? 'min-w-0 lg:col-span-2' : 'min-w-0'}><BlockView block={b} currency={user.currency} /></div>)}</div>
    </Page>
  );
}
