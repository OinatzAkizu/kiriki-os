'use client';
import clsx from 'clsx';
import { Ellipsis, PanelLeft, Pencil, SquarePen, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { fold } from '@/domain/format';
import { agentName } from '@/domain/modules';
import { api, useAction } from '../api';
import { Button } from '../ui/button';
import { ConfirmDialog, Overlay } from '../ui/dialog';
import { Menu } from '../ui/menu';

interface Item { id: string; title: string; agentKey: string; at: string }

export function ConversationList({ items }: { items: Item[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <aside aria-label="Conversaciones" className="hidden w-[248px] shrink-0 flex-col border-r border-line lg:flex"><List items={items} /></aside>
      <div className="flex shrink-0 items-center justify-between border-b border-line px-2 py-1 md:px-4 lg:hidden"><Button variant="ghost" size="sm" icon={<PanelLeft size={15} aria-hidden />} onClick={() => setOpen(true)}>Conversaciones</Button><Button variant="ghost" size="sm" icon={<SquarePen size={14} aria-hidden />} onClick={() => window.location.assign('/asistente')}>Nueva</Button></div>
      <Overlay kind="drawer" open={open} onClose={() => setOpen(false)} label="Conversaciones"><List items={items} onPick={() => setOpen(false)} /></Overlay>
    </>
  );
}

function List({ items, onPick }: { items: Item[]; onPick?: () => void }) {
  const path = usePathname();
  const router = useRouter();
  const { run } = useAction();
  const [q, setQ] = useState('');
  const [doomed, setDoomed] = useState<Item | null>(null);
  const [naming, setNaming] = useState<Item | null>(null);
  const [title, setTitle] = useState('');
  const shown = items.filter((i) => fold(i.title).includes(fold(q)));
  return (
    <>
      <div className="space-y-2 p-3">
        <Button className="w-full" icon={<SquarePen size={14} aria-hidden />} onClick={() => window.location.assign('/asistente')}>Nueva conversación</Button>
        {items.length > 6 && <input type="search" className="input" aria-label="Buscar conversación" placeholder="Buscar conversación" value={q} onChange={(e) => setQ(e.target.value)} />}
      </div>
      <ul className="min-h-0 flex-1 space-y-px overflow-y-auto px-2 pb-3">
        {shown.map((i) => { const on = path === `/asistente/${i.id}`; return (
          <li key={i.id} className={clsx('group flex items-center rounded-sm pr-1', on ? 'bg-raised' : 'hover:bg-raised/60')}>
            <Link href={`/asistente/${i.id}`} onClick={onPick} aria-current={on ? 'page' : undefined} className="min-w-0 flex-1 rounded-sm px-2 py-1.5"><span className="block truncate text-sm">{i.title}</span><span className="text-xs text-text-3">{agentName(i.agentKey)}</span></Link>
            <Menu label={`Acciones de ${i.title}`} items={[{ label: 'Cambiar título', icon: <Pencil size={14} aria-hidden />, onSelect: () => { setTitle(i.title); setNaming(i); } }, { label: 'Eliminar', icon: <Trash2 size={14} aria-hidden />, danger: true, onSelect: () => setDoomed(i) }]} trigger={(p) => <button type="button" {...p} aria-label={`Acciones de ${i.title}`} className="grid size-7 place-items-center rounded-sm text-text-3 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-text aria-expanded:opacity-100 pointer-coarse:opacity-100"><Ellipsis size={15} aria-hidden /></button>} />
          </li>
        ); })}
        {!shown.length && <li className="px-2 py-2 text-sm text-text-2">{items.length ? 'Ninguna coincide.' : 'Tus conversaciones aparecerán aquí.'}</li>}
      </ul>
      <ConfirmDialog open={!!doomed} title="Eliminar conversación" confirm="Eliminar" onClose={() => setDoomed(null)} onConfirm={async () => { const d = doomed!; setDoomed(null); const r = await run(() => api(`/api/conversations/${d.id}`, 'DELETE'), 'Conversación eliminada.'); if (r && path.endsWith(d.id)) router.push('/asistente'); }}>Se eliminan los mensajes de «{doomed?.title}». Lo que los agentes hayan creado en tus módulos se conserva.</ConfirmDialog>
      <Overlay kind="modal" open={!!naming} onClose={() => setNaming(null)} label="Cambiar título">
        <form className="p-5" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => api(`/api/conversations/${naming!.id}`, 'PATCH', { title }), 'Título cambiado.'); if (r) setNaming(null); }}>
          <label className="text-sm">Título<input autoFocus className="input mt-1.5" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></label>
          <div className="mt-4 flex justify-end gap-2"><Button onClick={() => setNaming(null)}>Cancelar</Button><Button type="submit" variant="primary" disabled={!title.trim()}>Guardar título</Button></div>
        </form>
      </Overlay>
    </>
  );
}
