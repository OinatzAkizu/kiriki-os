'use client';
import { Play, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { REPORT_TYPES, type ReportType } from '@/domain/schedule';
import { api, useAction } from '../api';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/dialog';

export function Switch({ on, label, busy, onChange }: { on: boolean; label: string; busy?: boolean; onChange: (v: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={busy} onClick={() => onChange(!on)} className={`hit h-5 w-9 relative shrink-0 rounded-full border transition-colors disabled:opacity-50 ${on ? 'border-transparent bg-mark' : 'border-line-strong bg-raised'}`}><span aria-hidden className={`absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full transition-[left] ${on ? 'left-[18px] bg-bg' : 'left-0.5 bg-text-2'}`} /></button>;
}

export function AutomationControls({ id, name, enabled }: { id: string; name: string; enabled: boolean }) {
  const router = useRouter();
  const { run, busy } = useAction();
  return (
    <div className="flex items-center gap-3">
      <Button size="sm" busy={busy} icon={<Play size={13} aria-hidden />} onClick={async () => { const r = await run(() => api<{ reportId?: string; runId?: string }>(`/api/automations/${id}/run`, 'POST')); if (r?.reportId) router.push(`/informes/${r.reportId}`); else if (r?.runId) router.push(`/ejecuciones/${r.runId}`); }}>Ejecutar ahora</Button>
      <Switch on={enabled} busy={busy} label={`Activar ${name}`} onChange={(v) => void run(() => api(`/api/records/automations/${id}`, 'PATCH', { enabled: v }), v ? 'Automatización activada.' : 'Automatización en pausa.')} />
    </div>
  );
}

export function ReportButtons() {
  const router = useRouter();
  const { run, busy } = useAction();
  return <div className="flex flex-wrap gap-2 pt-1">{(Object.keys(REPORT_TYPES) as ReportType[]).map((k) => <Button key={k} size="sm" disabled={busy} onClick={async () => { const r = await run(() => api<{ id: string }>('/api/reports', 'POST', { type: k })); if (r) router.push(`/informes/${r.id}`); }}>{REPORT_TYPES[k]}</Button>)}</div>;
}

export function DeleteReport({ id }: { id: string }) {
  const router = useRouter();
  const { run } = useAction();
  const [open, setOpen] = useState(false);
  return <><Button icon={<Trash2 size={14} aria-hidden />} onClick={() => setOpen(true)}>Eliminar</Button><ConfirmDialog open={open} title="Eliminar informe" confirm="Eliminar" onClose={() => setOpen(false)} onConfirm={async () => { const r = await run(() => api(`/api/reports/${id}`, 'DELETE'), 'Informe eliminado.'); if (r) router.push('/automatizaciones?vista=informes'); }}>No se puede deshacer. Tus datos no cambian.</ConfirmDialog></>;
}
