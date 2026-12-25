import Link from 'next/link';
import { ApprovalCard } from '@/components/chat/run';
import { RUN_STATUS, TRIGGERS } from '@/components/chat/run-status';
import { AgentSwitch, AssignTask } from '@/components/agents/controls';
import { DataTable } from '@/components/records/table';
import { LinkButton } from '@/components/ui/button';
import { Empty, Sheetlike, Status } from '@/components/ui/display';
import { Page, viewOf, type Search } from '@/components/ui/page';
import { plural } from '@/domain/format';
import { AGENT_KEYS, AGENT_NAMES, agentName } from '@/domain/modules';
import { formatDateTime, relativeTime } from '@/domain/time';
import { agentConfigs, toolsOf } from '@/server/agents/registry';
import { listProviders } from '@/server/ai';
import { requireUser } from '@/server/auth';
import { pendingApprovals, recentRuns } from '@/server/services/runs';

export const metadata = { title: 'Agentes' };

export default async function Agents({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const [agents, approvals, runs, providers] = await Promise.all([agentConfigs(user.id), pendingApprovals(user.id), recentRuns(user.id, { limit: 200 }), listProviders(user.id)]);
  const TABS = [{ key: 'agentes', label: 'Agentes' }, { key: 'aprobaciones', label: 'Aprobaciones', count: approvals.length }, { key: 'ejecuciones', label: 'Ejecuciones' }];
  const view = await viewOf(searchParams, TABS);
  const now = new Date();
  const base = providers.find((p) => p.isDefault) ?? providers[0];
  return (
    <Page title="Agentes" tabs={TABS} view={view} base="/agentes" actions={<AssignTask ready={!!base} agents={agents.map((a) => ({ key: a.key, name: a.name, enabled: a.enabled }))} />}>
      {view === 'agentes' && <>
        {!base && <div className="flex flex-wrap items-center gap-3 rounded-lg bg-wash px-4 py-3 text-on-wash"><p className="min-w-0 flex-1 basis-72 text-sm">Los agentes necesitan un modelo de IA para razonar. Sin él, sus consultas de datos siguen disponibles en el asistente.</p><LinkButton href="/configuracion?vista=ia" variant="primary">Conectar un proveedor</LinkButton></div>}
        <Sheetlike><ul className="divide-y divide-line">{agents.map((a) => { const mine = runs.filter((r) => r.agentKey === a.key); const last = mine[0]; const tools = toolsOf(a.key); const ps = providers.find((p) => p.id === a.providerId) ?? base; const live = mine.find((r) => ['queued', 'running', 'waiting'].includes(r.status)); return (
          <li key={a.key} className="relative grid items-center gap-x-6 gap-y-2 px-4 py-3 hover:bg-raised/60 grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_120px_84px]">
            <div className="min-w-0 max-md:col-span-2"><h2 className="text-base"><Link href={`/agentes/${a.key}`} className="after:absolute after:inset-0">{a.name}</Link></h2><p className="text-sm text-text-2">{a.role}</p></div>
            <div className="min-w-0 text-sm max-md:col-span-2">{last ? <><span className="block truncate">{last.input}</span><span className="text-xs text-text-3">{relativeTime(last.createdAt, now, user.timezone)}, {plural(mine.length, 'ejecución', 'ejecuciones')}</span></> : <span className="text-text-3">Sin ejecuciones</span>}</div>
            <div className="text-xs text-text-2">{!a.enabled ? <Status>Desactivado</Status> : live ? <Status tone={RUN_STATUS[live.status]!.tone} live>{RUN_STATUS[live.status]!.label}</Status> : <Status tone={ps ? 'pos' : 'muted'}>{ps ? 'Disponible' : 'Sin modelo'}</Status>}<span className="block truncate text-text-3">{plural(tools.length, 'herramienta', 'herramientas')}</span></div>
            <div className="relative z-10 justify-self-start md:justify-self-end">{a.key === 'kiriki' ? <span className="text-xs whitespace-nowrap text-text-3">Siempre activo</span> : <AgentSwitch agent={a.key} name={a.name} enabled={a.enabled} />}</div>
          </li>
        ); })}</ul></Sheetlike>
        <p className="max-w-[80ch] text-xs text-text-3">Ningún agente puede mover dinero, operar en bolsa, enviar mensajes ni navegar por internet: esas herramientas no existen en esta versión. Eliminar registros siempre requiere tu aprobación.</p>
      </>}
      {view === 'aprobaciones' && (approvals.length ? <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">{approvals.map((a) => <li key={a.id}><ApprovalCard a={a} /><Link href={`/ejecuciones/${a.runId}`} className="mt-1 inline-block text-xs text-text-2 underline underline-offset-2">Ver qué estaba haciendo</Link></li>)}</ul> : <Sheetlike><Empty title="Nada pendiente de aprobar">Cuando un agente quiera hacer algo que requiera tu permiso, se detendrá y lo verás aquí.</Empty></Sheetlike>)}
      {view === 'ejecuciones' && <Sheetlike><DataTable label="Ejecuciones" sort={{ key: 'at', desc: true }} empty={<Empty title="Sin ejecuciones" action={<LinkButton href="/asistente">Abrir el asistente</LinkButton>}>Cada tarea de un agente deja aquí su registro completo: herramientas, resultados, errores y aprobaciones.</Empty>}
        filters={[{ key: 'agent', label: 'Agente', options: AGENT_KEYS.map((k) => ({ value: k, label: AGENT_NAMES[k] })) }, { key: 'status', label: 'Estado', options: ['done', 'failed', 'cancelled', 'waiting', 'running'].map((s) => ({ value: s, label: RUN_STATUS[s]!.label })) }]}
        columns={[{ key: 'input', label: 'Tarea' }, { key: 'agent', label: 'Agente' }, { key: 'status', label: 'Estado' }, { key: 'trigger', label: 'Origen', minor: true }, { key: 'at', label: 'Inicio', format: 'date' }, { key: 'took', label: 'Duración (s)', format: 'number', minor: true }]}
        rows={runs.map((r) => ({ id: r.id, title: r.input, href: `/ejecuciones/${r.id}`, cells: { input: { v: r.input.slice(0, 160), sub: r.error ?? undefined }, agent: { v: r.agentKey, text: agentName(r.agentKey) }, status: { v: r.status, text: RUN_STATUS[r.status]?.label, status: true, tone: RUN_STATUS[r.status]?.tone }, trigger: TRIGGERS[r.trigger] ?? r.trigger, at: { v: r.createdAt.toISOString(), text: formatDateTime(r.createdAt, user.timezone) }, took: r.finishedAt ? Math.round((r.finishedAt.getTime() - r.createdAt.getTime()) / 100) / 10 : null } }))} /></Sheetlike>}
    </Page>
  );
}
