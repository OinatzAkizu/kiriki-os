'use client';
import clsx from 'clsx';
import { ArrowUp, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Insight } from '@/domain/insights';
import { api, useAction } from '../api';
import { Button, IconButton } from '../ui/button';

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

export function Alerts({ insights, max = 5 }: { insights: Insight[]; max?: number }) {
  const { run } = useAction();
  const [all, setAll] = useState(false);
  const [gone, setGone] = useState<string[]>([]);
  const list = insights.filter((i) => !gone.includes(i.key));
  if (!list.length) return <p className="py-2 text-sm text-text-2">Nada que atender ahora mismo.</p>;
  return (
    <>
      <ul className="divide-y divide-line">
        {(all ? list : list.slice(0, max)).map((i) => (
          <li key={i.key} className="group flex items-start gap-2.5 py-2">
            <span title={KIND[i.severity]} className={clsx('mt-[7px] size-1.5 shrink-0 rounded-full', DOT[i.severity])}><span className="sr-only">{KIND[i.severity]}</span></span>
            <div className="min-w-0 flex-1"><Link href={i.href} className="rounded-sm text-sm font-[510] hover:underline">{i.title}</Link><p className="text-xs text-text-2">{i.detail}</p></div>
            <IconButton label="Descartar aviso" side="left" className="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100" onClick={() => { setGone([...gone, i.key]); void run(() => api('/api/alerts/dismiss', 'POST', { key: i.key })); }}><X size={14} aria-hidden /></IconButton>
          </li>
        ))}
      </ul>
      {list.length > max && <Button size="sm" variant="ghost" className="-ml-2" onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver ${list.length - max} más`}</Button>}
    </>
  );
}

export function DemoButton({ variant = 'secondary' }: { variant?: 'primary' | 'secondary' }) {
  const { run, busy } = useAction();
  return <Button variant={variant} busy={busy} onClick={() => void run(() => api('/api/demo', 'POST'), 'Datos de demostración cargados.')}>Ver con datos de demostración</Button>;
}
