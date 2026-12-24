'use client';
import { useState } from 'react';
import type { AgentKey } from '@/domain/modules';
import { api, useAction } from '../api';
import { FieldShell } from '../records/form';
import { Button } from '../ui/button';
import { Section, Sheetlike } from '../ui/display';

type P = 'allow' | 'ask' | 'deny';
interface ToolRow { name: string; label: string; risk: 'read' | 'write' | 'sensitive'; permission: P; standard: P }
const GROUPS = [{ risk: 'read', title: 'Consultar', note: 'Leen tus datos. No cambian nada.' }, { risk: 'write', title: 'Modificar', note: 'Crean o cambian registros.' }, { risk: 'sensitive', title: 'Sensibles', note: 'Siempre necesitan tu aprobación.' }] as const;

export function AgentSettings({ agent, instructions, providerId, providers, tools }: { agent: AgentKey; instructions: string | null; providerId: string | null; providers: { id: string; label: string; model: string }[]; tools: ToolRow[] }) {
  const { run, busy } = useAction();
  const [text, setText] = useState(instructions ?? '');
  const [provider, setProvider] = useState(providerId ?? '');
  const [perms, setPerms] = useState<Record<string, P>>(Object.fromEntries(tools.map((x) => [x.name, x.permission])));
  const dirty = text !== (instructions ?? '') || provider !== (providerId ?? '') || tools.some((x) => perms[x.name] !== x.permission);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/api/agents/${agent}`, 'PATCH', { instructions: text.trim() || null, providerId: provider || null, permissions: Object.fromEntries(tools.filter((x) => perms[x.name] !== x.standard).map((x) => [x.name, perms[x.name]])) }), 'Configuración guardada.'); }}>
      <Sheetlike><Section title="Comportamiento"><div className="space-y-4 pt-1">
        <FieldShell id="ins" label="Instrucciones propias" help="Tono, criterios, qué priorizar. Se suman a sus reglas de fábrica, que no se pueden desactivar."><textarea id="ins" className="input" rows={4} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Por ejemplo: sé breve y dime siempre primero lo que va mal." /></FieldShell>
        <FieldShell id="prov" label="Modelo de IA" required><select id="prov" className="input" value={provider} onChange={(e) => setProvider(e.target.value)}><option value="">{providers.length ? 'El predeterminado' : 'No hay proveedores conectados'}</option>{providers.map((p) => <option key={p.id} value={p.id}>{p.label}, {p.model}</option>)}</select></FieldShell>
      </div></Section></Sheetlike>
      <Sheetlike><Section title="Permisos">
        {GROUPS.map((g) => { const list = tools.filter((x) => x.risk === g.risk); return list.length > 0 && (
          <fieldset key={g.risk} className="mt-2 first:mt-0"><legend className="text-xs text-text-2"><span className="text-text">{g.title}.</span> {g.note}</legend>
            <ul className="mt-1 gap-x-8 md:columns-2">{list.map((x) => <li key={x.name} className="flex break-inside-avoid items-center gap-4 border-b border-line py-1.5"><label htmlFor={x.name} className="min-w-0 flex-1 text-sm">{x.label}</label><select id={x.name} value={perms[x.name]} onChange={(e) => setPerms({ ...perms, [x.name]: e.target.value as P })} className="input !w-36 shrink-0">{x.risk !== 'sensitive' && <option value="allow">Permitir</option>}<option value="ask">{x.risk === 'sensitive' ? 'Pedir siempre' : 'Preguntar antes'}</option><option value="deny">No permitir</option></select></li>)}</ul>
          </fieldset>
        ); })}
        <p className="mt-3 text-xs text-text-3">Si un agente ha leído un documento durante una tarea, cualquier cambio posterior te pedirá permiso aunque aquí esté permitido.</p>
      </Section></Sheetlike>
      <div className="sticky bottom-0 -mx-1 flex gap-2 bg-bg px-1 py-3"><Button type="submit" variant="primary" busy={busy} disabled={!dirty}>Guardar cambios</Button>{dirty && <Button variant="ghost" onClick={() => { setText(instructions ?? ''); setProvider(providerId ?? ''); setPerms(Object.fromEntries(tools.map((x) => [x.name, x.permission]))); }}>Descartar</Button>}</div>
    </form>
  );
}
