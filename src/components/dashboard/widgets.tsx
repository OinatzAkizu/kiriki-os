'use client';
import clsx from 'clsx';
import { ArrowDown, ArrowUp, SlidersHorizontal, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Insight } from '@/domain/insights';
import { DEFAULT_HOME, HOME_BLOCK_INFO, HOME_BLOCKS, type HomeBlock } from '@/domain/preferences';
import { api, useAction } from '../api';
import { useRecords } from '../records/provider';
import { Button, IconButton, LinkButton } from '../ui/button';
import { Sheet } from '../ui/dialog';

export function AskBox() {
  const router = useRouter();
  const [q, setQ] = useState('');
  return (
    <form onSubmit={(e) => { e.preventDefault(); router.push(q.trim() ? `/asistente?texto=${encodeURIComponent(q.trim())}` : '/asistente'); }} className="flex max-w-[640px] items-center gap-1 rounded-md border border-line-strong bg-bg pr-1 focus-within:border-info">
      <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Pregunta a KIRIKI" placeholder="Pregunta a KIRIKI o encárgale algo" className="h-10 min-w-0 flex-1 bg-transparent px-3 text-base outline-none" />
      <button type="submit" aria-label="Abrir el asistente" className="grid size-8 place-items-center rounded-sm bg-action text-on-action"><ArrowUp size={16} aria-hidden /></button>
    </form>
  );
}

const DOT = { critical: 'bg-neg', warning: 'bg-warn', opportunity: 'bg-pos', info: 'bg-info' };
const KIND = { critical: 'Urgente', warning: 'Atención', opportunity: 'Oportunidad', info: 'Información' };

/** Avisos y decisiones: cada uno dice de dónde sale, enlaza a su origen y, si se puede, se resuelve aquí mismo. */
export function InsightList({ insights, max = 5, empty = 'Nada que atender ahora mismo.' }: { insights: Insight[]; max?: number; empty?: string }) {
  const { run } = useAction();
  const { patch, create } = useRecords();
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const list = insights.filter((i) => !gone.includes(i.key));
  if (!list.length) return <p className="py-2 text-sm text-text-2">{empty}</p>;
  return (
    <>
      <ul className="divide-y divide-line">
        {(all ? list : list.slice(0, max)).map((i) => (
          <li key={i.key} className="group relative flex items-start gap-2.5 py-2.5">
            <span title={KIND[i.severity]} className={clsx('mt-[7px] size-1.5 shrink-0 rounded-full', DOT[i.severity])}><span className="sr-only">{KIND[i.severity]}</span></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-[510]">{i.acts?.length ? i.title : <><Link href={i.href} className="after:absolute after:inset-0 md:hidden">{i.title}</Link><span className="max-md:hidden">{i.title}</span></>}</p><p className="text-xs text-text-2">{i.detail}</p>
              <div className={clsx('mt-1.5 flex flex-wrap gap-1.5', !i.acts?.length && 'max-md:hidden')}>
                {i.acts?.map((a) => a.kind === 'patch'
                  ? <Button key={a.label} size="sm" busy={busy === `${i.key}${a.label}`} disabled={!!busy} onClick={async () => { setBusy(`${i.key}${a.label}`); await patch(a.entity, a.id, a.values, a.done); setBusy(null); }}>{a.label}</Button>
                  : <Button key={a.label} size="sm" onClick={() => create(a.entity, a.defaults)}>{a.label}</Button>)}
                <LinkButton href={i.href} size="sm" variant={i.acts?.length ? 'ghost' : 'secondary'}>{i.action}</LinkButton>
              </div>
            </div>
            {!i.locked && <IconButton label={i.decision ? 'Descartar pregunta' : 'Descartar aviso'} side="left" className="z-10 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100" onClick={() => { setGone([...gone, i.key]); void run(() => api('/api/alerts/dismiss', 'POST', { key: i.key })); }}><X size={14} aria-hidden /></IconButton>}
          </li>
        ))}
      </ul>
      {list.length > max && <Button size="sm" variant="ghost" className="-ml-2" onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver ${list.length - max} más`}</Button>}
    </>
  );
}

/** Elegir qué bloques se ven en el centro de operaciones y en qué orden. */
export function CustomizeHome({ home }: { home?: HomeBlock[] }) {
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  const shown = home ?? DEFAULT_HOME;
  const [order, setOrder] = useState<HomeBlock[]>([]);
  const [on, setOn] = useState<Set<HomeBlock>>(new Set());
  const start = () => { setOrder([...shown, ...HOME_BLOCKS.filter((b) => !shown.includes(b))]); setOn(new Set(shown)); setOpen(true); };
  const move = (i: number, d: number) => setOrder((o) => { const x = [...o]; [x[i], x[i + d]] = [x[i + d]!, x[i]!]; return x; });
  const save = async (blocks: HomeBlock[]) => { if (await run(async () => { await api('/api/settings', 'PATCH', { preferences: { home: blocks } }); return true; }, 'Centro de operaciones actualizado.')) setOpen(false); };
  return (
    <>
      <Button size="sm" variant="ghost" icon={<SlidersHorizontal size={13} aria-hidden />} onClick={start}>Personalizar</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Personalizar el centro de operaciones" footer={<><Button variant="primary" busy={busy} onClick={() => void save(order.filter((b) => on.has(b)))}>Guardar orden</Button><Button variant="ghost" disabled={busy} onClick={() => void save(DEFAULT_HOME)}>Restablecer</Button></>}>
        <p className="mb-2 text-sm text-text-2">Marca lo que quieres ver y ordénalo. El resumen del día y las acciones rápidas están siempre arriba.</p>
        <ul className="divide-y divide-line">{order.map((b, i) => (
          <li key={b} className="flex items-center gap-3 py-2.5">
            <input id={`h-${b}`} type="checkbox" className="check hit" checked={on.has(b)} onChange={() => setOn((s) => { const x = new Set(s); if (!x.delete(b)) x.add(b); return x; })} />
            <label htmlFor={`h-${b}`} className="min-w-0 flex-1 text-sm">{HOME_BLOCK_INFO[b].label}<span className="block text-xs text-text-2">{HOME_BLOCK_INFO[b].help}</span></label>
            <IconButton label={`Subir ${HOME_BLOCK_INFO[b].label}`} side="left" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={15} aria-hidden /></IconButton>
            <IconButton label={`Bajar ${HOME_BLOCK_INFO[b].label}`} side="left" disabled={i === order.length - 1} onClick={() => move(i, 1)}><ArrowDown size={15} aria-hidden /></IconButton>
          </li>
        ))}</ul>
      </Sheet>
    </>
  );
}

/** Entrar o salir cambia de datos por completo: se recarga para que no quede nada en pantalla del otro entorno. */
export const switchDemo = async (run: ReturnType<typeof useAction>['run'], method: 'POST' | 'PATCH' | 'DELETE') => {
  if (await run(async () => { await api('/api/demo', method, method === 'PATCH' ? { active: false } : undefined); return true; })) window.location.assign('/');
};
export function DemoButton({ variant = 'secondary', children = 'Ver la demostración' }: { variant?: 'primary' | 'secondary'; children?: string }) {
  const { run, busy } = useAction();
  return <Button variant={variant} busy={busy} onClick={() => void switchDemo(run, 'POST')}>{children}</Button>;
}
