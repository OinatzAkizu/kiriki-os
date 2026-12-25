'use client';
import clsx from 'clsx';
import { Check, Download, LoaderCircle, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { CAPABILITIES, CAPABILITY_KEYS, VERDICTS, verdictOf, type CapabilityReport } from '@/domain/capabilities';
import { api, ApiError, useAction } from '../api';
import { DemoButton, switchDemo } from '../dashboard/widgets';
import { FieldShell } from '../records/form';
import { useShell } from '../shell/context';
import { Button } from '../ui/button';
import { ConfirmDialog, Overlay, Sheet } from '../ui/dialog';
import { Empty, ErrorNote, Section, Sheetlike, Status } from '../ui/display';

/** Envía un formulario y reparte los errores por campo. */
function useForm() {
  const { run, busy } = useAction();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = (fn: () => Promise<unknown>, done: string) => run(async () => {
    setErrors({});
    try { await fn(); return true; } catch (e) { if (e instanceof ApiError) setErrors(e.fields); throw e; }
  }, done);
  return { submit, busy, errors };
}

export function ProfileForm({ user, zones, locked }: { locked: boolean; user: { name: string; email: string; timezone: string; currency: string; theme: string }; zones: string[] }) {
  const { submit, busy, errors } = useForm();
  const { theme, setTheme } = useShell();
  const [v, setV] = useState({ name: user.name, timezone: user.timezone, currency: user.currency });
  return (
    <form method="post" className="grid gap-4 pt-1 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void submit(() => api('/api/settings', 'PATCH', v), 'Perfil guardado.'); }}>
      <FieldShell id="p-n" label="Nombre" required error={errors.name}><input id="p-n" className="input" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></FieldShell>
      <FieldShell id="p-e" label="Correo" required><input id="p-e" className="input" value={user.email} disabled /></FieldShell>
      <FieldShell id="p-z" label="Zona horaria" required error={errors.timezone} help="Define qué es «hoy» y cuándo se ejecutan las automatizaciones."><select id="p-z" className="input" value={v.timezone} onChange={(e) => setV({ ...v, timezone: e.target.value })}>{[...new Set([user.timezone, ...zones])].map((z) => <option key={z}>{z}</option>)}</select></FieldShell>
      <FieldShell id="p-c" label="Divisa" required error={errors.currency} help="Cambia el símbolo. No convierte los importes ya guardados."><select id="p-c" className="input" value={v.currency} onChange={(e) => setV({ ...v, currency: e.target.value })}>{[...new Set([user.currency, 'EUR', 'USD', 'GBP', 'CHF', 'MXN', 'COP', 'ARS', 'CLP', 'PEN'])].map((c) => <option key={c}>{c}</option>)}</select></FieldShell>
      <FieldShell id="p-t" label="Tema" required><select id="p-t" className="input" value={theme} onChange={(e) => setTheme(e.target.value)}><option value="dark">Oscuro</option><option value="light">Claro</option><option value="system">El del sistema</option></select></FieldShell>
      <div className="sm:col-span-2">{locked ? <p className="text-sm text-text-2">Estás en la demostración: aquí solo cambia el tema. Vuelve a tus datos para editar tu perfil o tu contraseña.</p> : <Button type="submit" variant="primary" busy={busy}>Guardar perfil</Button>}</div>
    </form>
  );
}

export function PasswordForm() {
  const { submit, busy, errors } = useForm();
  const [v, setV] = useState({ password: '', next: '' });
  return (
    <form method="post" className="grid gap-4 pt-1 sm:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); if (await submit(() => api('/api/account/password', 'POST', v), 'Contraseña cambiada. Se han cerrado las demás sesiones.')) setV({ password: '', next: '' }); }}>
      <FieldShell id="pw-a" label="Contraseña actual" required error={errors.password}><input id="pw-a" type="password" autoComplete="current-password" className="input" value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} /></FieldShell>
      <FieldShell id="pw-b" label="Contraseña nueva" required error={errors.next} help="Al menos 10 caracteres."><input id="pw-b" type="password" autoComplete="new-password" className="input" value={v.next} onChange={(e) => setV({ ...v, next: e.target.value })} /></FieldShell>
      <div className="sm:col-span-2"><Button type="submit" busy={busy} disabled={!v.password || !v.next}>Cambiar contraseña</Button></div>
    </form>
  );
}

interface ProviderItem { id: string; kind: string; label: string; baseUrl: string | null; model: string; effort: string | null; isDefault: boolean; hasKey: boolean; keyHint: string | null; report: CapabilityReport | null; /** La prueba se quedó a medias al cerrarse el servidor */ stale: boolean; checked: string | null }
const KINDS: Record<string, string> = { anthropic: 'Anthropic', openai_compatible: 'Compatible con OpenAI' };

const seconds = (ms: number) => (ms < 950 ? 'menos de 1 s' : `${Math.round(ms / 1000)} s`);
/** Resultado de cada prueba, con lo que se pidió y lo que hizo el modelo. */
function Capabilities({ report, running }: { report: CapabilityReport; running: boolean }) {
  const verdict = VERDICTS[verdictOf(report)];
  const next = running ? CAPABILITY_KEYS.find((k) => !report.results.some((r) => r.key === k)) : undefined;
  return (
    <div className="basis-full">
      <p role="status" className="text-sm text-text-2">{running ? `Probando ${Math.min(report.results.length + 1, CAPABILITY_KEYS.length)} de ${CAPABILITY_KEYS.length}. En un equipo sin tarjeta gráfica puede tardar varios minutos; puedes seguir trabajando.` : report.status === 'failed' ? report.error : verdict.detail}</p>
      <ul className="mt-2 divide-y divide-line border-y border-line">{CAPABILITY_KEYS.map((k) => {
        const r = report.results.find((x) => x.key === k);
        return (
          <li key={k} className="flex items-start gap-2.5 py-2 text-sm">
            <span className={clsx('mt-0.5 grid size-4 shrink-0 place-items-center', r ? (r.ok ? 'text-pos' : 'text-neg') : 'text-text-3')}>{r ? (r.ok ? <Check size={15} aria-label="Superada" /> : <X size={15} aria-label="No superada" />) : k === next ? <LoaderCircle size={14} className="animate-spin" aria-label="En curso" /> : <span aria-label="Sin probar" className="size-1.5 rounded-full bg-text-3/50" />}</span>
            <span className="min-w-0 flex-1">{CAPABILITIES[k].label}<span className="block text-xs break-words text-text-2">{r ? r.detail : CAPABILITIES[k].why}</span></span>
            {r && <span className="num shrink-0 text-xs text-text-3">{seconds(r.ms)}</span>}
          </li>
        );
      })}</ul>
    </div>
  );
}

export function Providers({ items, locked }: { items: ProviderItem[]; locked: boolean }) {
  const router = useRouter();
  const [shown, setShown] = useState<string | null>(null);
  const running = items.some((p) => p.report?.status === 'running' && !p.stale);
  useEffect(() => { if (!running) return; const id = setInterval(() => router.refresh(), 3000); return () => clearInterval(id); }, [running, router]);
  const { run, busy } = useAction();
  const [edit, setEdit] = useState<ProviderItem | 'new' | null>(null);
  const [doomed, setDoomed] = useState<ProviderItem | null>(null);
  return (
    <>
      <p className="max-w-[72ch] text-sm text-text-2">KIRIKI OS no incluye ningún modelo. Conecta un servicio comercial con tu clave o un modelo en tu equipo con Ollama, LM Studio o vLLM. La clave se guarda cifrada en el servidor y nunca vuelve al navegador.</p>
      {locked && <p className="text-sm text-text-2">En la demostración se usan tus modelos, pero solo puedes cambiarlos desde tus datos.</p>}
      <Sheetlike>
        {items.length ? <ul className="divide-y divide-line">{items.map((p) => { const live = p.report?.status === 'running' && !p.stale; const verdict = VERDICTS[p.stale ? 'untested' : verdictOf(p.report)]; const open = live || shown === p.id; return (
          <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="min-w-0 flex-1 basis-60"><h2 className="text-base">{p.label}{p.isDefault && <span className="ml-2 text-xs font-normal text-text-3">Predeterminado</span>}</h2><p className="truncate font-mono text-xs text-text-2">{p.model}</p><p className="text-xs text-text-3">{KINDS[p.kind]}{p.baseUrl ? `, ${p.baseUrl}` : ''}{p.hasKey ? `, clave ${p.keyHint}` : ', sin clave'}</p>{!live && p.checked && p.report && <p className="text-xs text-text-3">Probado {p.checked} con {p.report.model}</p>}{p.stale && <p className="text-xs text-warn">La última prueba se interrumpió. Repítela.</p>}</div>
            <Status tone={live ? 'info' : verdict.tone}>{live ? 'Probando' : verdict.label}</Status>
            {!locked && <div className="flex flex-wrap gap-2"><Button size="sm" busy={busy} disabled={live} onClick={() => { setShown(p.id); void run(() => api(`/api/providers/${p.id}/check`, 'POST')); }}>Probar capacidades</Button>{p.report && !live && <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setShown(open ? null : p.id)}>{open ? 'Ocultar resultado' : 'Ver resultado'}</Button>}<Button size="sm" onClick={() => setEdit(p)}>Editar</Button><Button size="sm" variant="ghost" onClick={() => setDoomed(p)}>Quitar</Button></div>}
            {open && p.report && <Capabilities report={p.report} running={live} />}
          </li>
        ); })}</ul> : <Empty title="Sin proveedores" action={locked ? undefined : <Button variant="primary" onClick={() => setEdit('new')}>Conectar un proveedor</Button>}>Sin un modelo, los paneles, informes, alertas y consultas directas funcionan igual. La conversación y las tareas de agente, no.</Empty>}
      </Sheetlike>
      {items.length > 0 && !locked && <Button variant="primary" onClick={() => setEdit('new')}>Conectar otro proveedor</Button>}
      {edit && <ProviderSheet key={edit === 'new' ? 'new' : edit.id} item={edit === 'new' ? null : edit} first={!items.length} onClose={() => setEdit(null)} />}
      <ConfirmDialog open={!!doomed} title="Quitar proveedor" confirm="Quitar" onClose={() => setDoomed(null)} onConfirm={async () => { await run(() => api(`/api/providers/${doomed!.id}`, 'DELETE'), 'Proveedor eliminado.'); setDoomed(null); }}>Se borra la clave guardada de «{doomed?.label}». Los agentes que lo usaban pasarán al predeterminado.</ConfirmDialog>
    </>
  );
}

function ProviderSheet({ item, first, onClose }: { item: ProviderItem | null; first: boolean; onClose: () => void }) {
  const id = useId();
  const { submit, busy, errors } = useForm();
  const [v, setV] = useState({ kind: item?.kind ?? 'anthropic', label: item?.label ?? 'Anthropic', baseUrl: item?.baseUrl ?? '', model: item?.model ?? '', effort: item?.effort ?? '', apiKey: '', isDefault: item?.isDefault ?? first });
  const [models, setModels] = useState<{ id: string; name?: string }[] | null>(null);
  const [looking, setLooking] = useState(false);
  const [failure, setFailure] = useState('');
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const compatible = v.kind === 'openai_compatible';
  const load = async () => {
    setLooking(true);
    setFailure('');
    try {
      const r = await api<{ models: { id: string; name?: string }[] }>('/api/providers/models', 'POST', { kind: v.kind, baseUrl: v.baseUrl || null, apiKey: v.apiKey || null, ...(item ? { providerId: item.id } : {}) });
      const list = r.models;
      setModels(list);
      if (!list.length) setFailure('El proveedor no ha devuelto ningún modelo. Escribe su nombre a mano.');
      else if (!v.model) set({ model: list[0]!.id });
    } catch (e) { setFailure((e as Error).message); }
    setLooking(false);
  };
  const save = async () => {
    const body = { ...v, baseUrl: v.baseUrl || null, effort: v.effort || null, apiKey: v.apiKey || undefined };
    if (await submit(() => (item ? api(`/api/providers/${item.id}`, 'PUT', body) : api('/api/providers', 'POST', body)), 'Proveedor guardado. Prueba sus capacidades antes de usarlo.')) onClose();
  };
  return (
    <Sheet open onClose={onClose} title={item ? 'Editar proveedor' : 'Conectar un proveedor'} footer={<><Button type="submit" form={id} variant="primary" busy={busy}>Guardar proveedor</Button><Button variant="ghost" onClick={onClose}>Cancelar</Button></>}>
      <form id={id} method="post" className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <FieldShell id="k" label="Tipo" required><select id="k" className="input" value={v.kind} onChange={(e) => { const kind = e.target.value; set({ kind, label: item ? v.label : kind === 'anthropic' ? 'Anthropic' : 'Modelo local', baseUrl: kind === 'anthropic' ? '' : 'http://localhost:11434/v1', model: '' }); setModels(null); }}><option value="anthropic">Anthropic</option><option value="openai_compatible">Compatible con OpenAI (OpenAI, OpenRouter, Ollama, LM Studio…)</option></select></FieldShell>
        <FieldShell id="l" label="Nombre" required error={errors.label}><input id="l" className="input" value={v.label} onChange={(e) => set({ label: e.target.value })} /></FieldShell>
        {compatible && <FieldShell id="b" label="Dirección del servicio" required error={errors.baseUrl} help="Termina en /v1. Para Ollama en este equipo, http://localhost:11434/v1. Si KIRIKI corre en Docker, http://host.docker.internal:11434/v1"><input id="b" className="input" inputMode="url" value={v.baseUrl} onChange={(e) => set({ baseUrl: e.target.value })} /></FieldShell>}
        <FieldShell id="a" label="Clave de API" required={!compatible} error={errors.apiKey} help={item?.hasKey ? `Guardada, ${item.keyHint}. Déjalo vacío para conservarla.` : compatible ? 'Los modelos locales no suelen necesitarla.' : 'La creas en la consola de tu proveedor.'}><input id="a" type="password" autoComplete="off" className="input" value={v.apiKey} onChange={(e) => set({ apiKey: e.target.value })} /></FieldShell>
        <FieldShell id="m" label="Modelo" required error={errors.model} help={models ? undefined : 'Carga la lista desde el proveedor o escribe el identificador.'}><div className="flex gap-2">{models?.length ? <select id="m" className="input" value={v.model} onChange={(e) => set({ model: e.target.value })}>{!models.some((m) => m.id === v.model) && v.model && <option>{v.model}</option>}{models.map((m) => <option key={m.id} value={m.id}>{m.name ?? m.id}</option>)}</select> : <input id="m" className="input font-mono" value={v.model} onChange={(e) => set({ model: e.target.value })} />}<Button busy={looking} onClick={() => void load()}>Cargar lista</Button></div></FieldShell>
        {failure && <ErrorNote>{failure}</ErrorNote>}
        <FieldShell id="e" label="Esfuerzo de razonamiento" required help="Solo algunos modelos lo admiten. Más esfuerzo tarda y cuesta más."><select id="e" className="input" value={v.effort} onChange={(e) => set({ effort: e.target.value })}><option value="">El del modelo</option><option value="low">Bajo</option><option value="medium">Medio</option><option value="high">Alto</option></select></FieldShell>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="check" checked={v.isDefault} onChange={(e) => set({ isDefault: e.target.checked })} />Usar como predeterminado</label>
        <p className="text-xs text-text-3">Al conversar, los datos que consulte el agente se envían a este proveedor. Con un modelo local no salen de tu red.</p>
      </form>
    </Sheet>
  );
}

export function AccountData({ demo }: { demo: 'none' | 'ready' | 'inside' }) {
  const inside = demo === 'inside';
  const { submit, busy, errors } = useForm();
  const { run, busy: removing } = useAction();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  return (
    <>
      <Sheetlike className="hairline-grid">
        <Section title="Exportar mis datos"><p className="text-sm text-text-2">Un archivo JSON con todo lo que has registrado, tus conversaciones, la memoria y el historial. No incluye la contraseña ni las claves de IA. Los archivos originales se descargan desde Documentos.</p>{inside ? <p className="mt-3 text-sm text-text-3">Disponible al volver a tus datos.</p> : <a href="/api/export" download className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-sm border border-line-strong/60 px-3 text-sm font-[510] hover:bg-raised"><Download size={14} aria-hidden />Exportar datos</a>}</Section>
        <Section title="Demostración"><p className="text-sm text-text-2">{inside ? 'Estás dentro. Lo que cambies aquí se queda aquí: tus registros están en un entorno separado.' : 'Un entorno aparte con datos inventados para probar cada módulo. No comparte registros, saldos ni memoria con los tuyos, y borrarlo no los toca.'}</p><div className="mt-3 flex flex-wrap gap-2">{inside ? <Button variant="primary" busy={removing} onClick={() => void switchDemo(run, 'PATCH')}>Volver a mis datos</Button> : <DemoButton>{demo === 'ready' ? 'Entrar en la demostración' : 'Ver la demostración'}</DemoButton>}{demo !== 'none' && <Button variant="ghost" busy={removing} onClick={() => void switchDemo(run, 'DELETE')}>Borrar demostración</Button>}</div></Section>
        {!inside && <Section title="Eliminar la cuenta"><p className="text-sm text-text-2">Borra de inmediato tu usuario y todo lo que contiene: registros, documentos, memoria, conversaciones y claves. No se puede deshacer; exporta antes lo que quieras conservar.</p><Button variant="danger" className="mt-3" onClick={() => setOpen(true)}>Eliminar mi cuenta</Button></Section>}
      </Sheetlike>
      <Overlay kind="modal" open={open} onClose={() => setOpen(false)} label="Eliminar la cuenta">
        <form method="post" className="space-y-4 p-5" onSubmit={async (e) => { e.preventDefault(); if (await submit(() => api('/api/account', 'DELETE', { password }), 'Cuenta eliminada.')) window.location.assign('/registro'); }}>
          <h2 className="text-base">Eliminar la cuenta y todos los datos</h2>
          <FieldShell id="del" label="Escribe tu contraseña para confirmarlo" required error={errors.password}><input id="del" type="password" autoFocus autoComplete="current-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} /></FieldShell>
          <div className="flex justify-end gap-2"><Button onClick={() => setOpen(false)}>Cancelar</Button><Button type="submit" variant="danger" busy={busy} disabled={!password}>Eliminar todo</Button></div>
        </form>
      </Overlay>
    </>
  );
}
