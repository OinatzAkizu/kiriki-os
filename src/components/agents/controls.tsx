'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { AgentKey } from '@/domain/modules';
import { api, useAction } from '../api';
import { Switch } from '../automations/controls';
import { FieldShell } from '../records/form';
import { Button, LinkButton } from '../ui/button';
import { Sheet } from '../ui/dialog';

export function AgentSwitch({ agent, name, enabled }: { agent: AgentKey; name: string; enabled: boolean }) {
  const { run, busy } = useAction();
  return <Switch on={enabled} busy={busy} label={`Activar agente ${name}`} onChange={(v) => void run(() => api(`/api/agents/${agent}`, 'PATCH', { enabled: v }), v ? `${name} activado.` : `${name} desactivado. No recibirá tareas.`)} />;
}

export function AssignTask({ agents, ready, only }: { agents: { key: AgentKey; name: string; enabled: boolean }[]; ready: boolean; only?: AgentKey }) {
  const router = useRouter();
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [agent, setAgent] = useState<AgentKey>(only ?? 'kiriki');
  const [text, setText] = useState('');
  if (!ready) return <LinkButton href="/configuracion?vista=ia" variant="primary">Conectar un proveedor</LinkButton>;
  return (
    <>
      <Button variant="primary" disabled={!!only && !agents.find((a) => a.key === only)?.enabled} onClick={() => setOpen(true)}>Asignar tarea</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Asignar tarea" footer={<><Button variant="primary" type="submit" form="asignar" busy={busy} disabled={!text.trim()}>Asignar tarea</Button><Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button></>}>
        <form id="asignar" className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => api<{ runId: string }>('/api/chat', 'POST', { text, agentKey: agent }), 'Tarea asignada.'); if (r) router.push(`/ejecuciones/${r.runId}`); }}>
          {!only && <FieldShell id="ag" label="Agente" required help={agent === 'kiriki' ? 'KIRIKI reparte el trabajo entre los especialistas que hagan falta.' : undefined}><select id="ag" className="input" value={agent} onChange={(e) => setAgent(e.target.value as AgentKey)}>{agents.map((a) => <option key={a.key} value={a.key} disabled={!a.enabled}>{a.name}</option>)}</select></FieldShell>}
          <FieldShell id="tx" label="Qué tiene que hacer" required help="Seguirás su trabajo paso a paso y te pedirá permiso para los cambios importantes."><textarea id="tx" className="input" rows={6} maxLength={12000} value={text} onChange={(e) => setText(e.target.value)} /></FieldShell>
        </form>
      </Sheet>
    </>
  );
}
