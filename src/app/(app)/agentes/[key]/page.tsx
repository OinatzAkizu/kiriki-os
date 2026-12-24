import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AgentSettings } from '@/components/agents/settings';
import { AgentSwitch, AssignTask } from '@/components/agents/controls';
import { RUN_STATUS, TRIGGERS } from '@/components/chat/run-status';
import { Section, Sheetlike, Status } from '@/components/ui/display';
import { Page } from '@/components/ui/page';
import { isAgentKey } from '@/domain/modules';
import { relativeTime } from '@/domain/time';
import { agentConfig, permissionFor, toolsOf } from '@/server/agents/registry';
import { listProviders } from '@/server/ai';
import { requireUser } from '@/server/auth';
import { recentRuns } from '@/server/services/runs';

export const metadata = { title: 'Agente' };

export default async function Agent({ params }: { params: Promise<{ key: string }> }) {
  const user = await requireUser();
  const { key } = await params;
  if (!isAgentKey(key)) notFound();
  const [a, providers, runs] = await Promise.all([agentConfig(user.id, key), listProviders(user.id), recentRuns(user.id, { agentKey: key, limit: 12 })]);
  const now = new Date();
  return (
    <Page title={a.name} back={{ href: '/agentes', label: 'Agentes' }} actions={<>{key === 'kiriki' ? <span className="text-xs whitespace-nowrap text-text-3">Siempre activo</span> : <span className="flex items-center gap-2 text-sm text-text-2">{a.enabled ? 'Activado' : 'Desactivado'}<AgentSwitch agent={key} name={a.name} enabled={a.enabled} /></span>}<AssignTask only={key} ready={providers.length > 0} agents={[{ key, name: a.name, enabled: a.enabled }]} /></>}>
      <p className="max-w-[70ch] text-base text-text-2">{a.role}.</p>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <AgentSettings agent={key} instructions={a.instructions} providerId={a.providerId} providers={providers.map((p) => ({ id: p.id, label: p.label, model: p.model }))} tools={toolsOf(key).map((x) => ({ name: x.name, label: x.label, risk: x.risk, permission: permissionFor(x, a.permissions), standard: x.permission }))} />
        <Sheetlike><Section title="Últimas ejecuciones">{runs.length ? <ul className="divide-y divide-line">{runs.map((r) => <li key={r.id}><Link href={`/ejecuciones/${r.id}`} className="block py-2 hover:text-mark"><span className="block truncate text-sm">{r.input}</span><span className="flex items-center gap-2 text-xs text-text-3"><Status tone={RUN_STATUS[r.status]?.tone}>{RUN_STATUS[r.status]?.label}</Status>{TRIGGERS[r.trigger]}, {relativeTime(r.createdAt, now, user.timezone)}</span></Link></li>)}</ul> : <p className="py-1 text-sm text-text-2">Todavía no ha trabajado.</p>}</Section></Sheetlike>
      </div>
    </Page>
  );
}
