'use client';
import clsx from 'clsx';
import { Expand, SquarePen, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Insight } from '@/domain/insights';
import { MODULES } from '@/domain/modules';
import { api } from '../api';
import { Chat } from '../chat/chat';
import { IconButton, LinkButton } from '../ui/button';
import { Skeleton } from '../ui/display';
import { useShell } from './context';

interface Around { module: string; insights: Insight[]; activity: { id: string; text: string; when: string; href?: string }[] }

export function SidePanel({ onClose }: { onClose?: () => void }) {
  const { module } = useShell();
  const [tab, setTab] = useState<'chat' | 'context'>('chat');
  const [conversation, setConversation] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  return (
    <>
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line px-2">
        <div role="tablist" aria-label="Panel" className="flex gap-0.5">
          {(['chat', 'context'] as const).map((k) => <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={clsx('h-7 rounded-sm px-2 text-sm', tab === k ? 'bg-raised font-[510]' : 'text-text-2 hover:text-text')}>{k === 'chat' ? 'Asistente' : 'Contexto'}</button>)}
        </div>
        <div className="ml-auto flex">
          {tab === 'chat' && conversation && <><IconButton label="Nueva conversación" side="left" onClick={() => { setConversation(null); setRound(round + 1); }}><SquarePen size={15} aria-hidden /></IconButton><LinkButton href={`/asistente/${conversation}`} variant="ghost" size="sm" icon={<Expand size={14} aria-hidden />}><span className="sr-only">Abrir en el asistente</span></LinkButton></>}
          {onClose && <IconButton label="Cerrar" side="left" onClick={onClose}><X size={16} aria-hidden /></IconButton>}
        </div>
      </div>
      <div className={clsx('min-h-0 flex-1', tab !== 'chat' && 'hidden')}><Chat key={round} compact agent={MODULES[module].agent} onConversation={setConversation} /></div>
      {tab === 'context' && <Context key={module} module={module} />}
    </>
  );
}

function Context({ module }: { module: keyof typeof MODULES }) {
  const [d, setD] = useState<Around | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api<Around>(`/api/context?module=${module}`).then((r) => { if (live) setD(r); }).catch((e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [module]);
  if (error) return <p className="p-4 text-sm text-neg">{error}</p>;
  if (!d) return <div className="space-y-3 p-4"><Skeleton className="h-4 w-32" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>;
  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
      <section>
        <h2 className="text-sm">Avisos de {module === 'home' ? 'todas las áreas' : MODULES[module].label}</h2>
        {d.insights.length ? <ul className="mt-1 divide-y divide-line">{d.insights.map((i) => <li key={i.key} className="py-2"><Link href={i.href} className="text-sm hover:underline">{i.title}</Link><p className="text-xs text-text-2">{i.detail}</p></li>)}</ul> : <p className="mt-1 text-sm text-text-2">Nada que atender ahora mismo.</p>}
      </section>
      <section>
        <h2 className="text-sm">Últimos cambios</h2>
        {d.activity.length ? <ul className="mt-1 divide-y divide-line">{d.activity.map((a) => <li key={a.id} className="py-2 text-sm">{a.text}<p className="text-xs text-text-3">{a.when}</p></li>)}</ul> : <p className="mt-1 text-sm text-text-2">Todavía no hay cambios registrados aquí.</p>}
      </section>
    </div>
  );
}
