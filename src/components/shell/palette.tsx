'use client';
import clsx from 'clsx';
import { CornerDownLeft, LoaderCircle, MessageSquareText, Plus, Search, SunMoon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ENTITIES, type EntityKey } from '@/domain/entities';
import { fold } from '@/domain/format';
import { MODULES, type ModuleKey } from '@/domain/modules';
import { api } from '../api';
import { useRecords } from '../records/provider';
import { Overlay } from '../ui/dialog';
import { useShell } from './context';
import { GO, ICONS } from './nav';

interface Item { id: string; label: string; hint?: string; icon: ReactNode; run: () => void; group: string }
interface Hit { id: string; title: string; kind: string; href: string }

export function Palette({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Overlay kind="palette" open={open} onClose={onClose} label="Buscar o ejecutar">{open && <Body onClose={onClose} />}</Overlay>;
}

function Body({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { create } = useRecords();
  const { theme, setTheme } = useShell();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ q: string; hits: Hit[] }>({ q: '', hits: [] });
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const text = q.trim();
  const searching = text.length >= 2 && found.q !== text;

  useEffect(() => {
    if (text.length < 2) return;
    let live = true;
    const id = setTimeout(() => {
      api<{ results: Hit[] }>(`/api/search?q=${encodeURIComponent(text)}`).then((r) => { if (live) setFound({ q: text, hits: r.results }); }).catch(() => { if (live) setFound({ q: text, hits: [] }); });
    }, 160);
    return () => { live = false; clearTimeout(id); };
  }, [text]);

  const items = useMemo<Item[]>(() => {
    const f = fold(text);
    const go = (href: string) => () => { onClose(); router.push(href); };
    const pages = (Object.keys(MODULES) as ModuleKey[]).map((k): Item => { const I = ICONS[k]; return { id: k, label: MODULES[k].label, hint: GO[k] ? `G ${GO[k]!.toUpperCase()}` : undefined, icon: <I size={15} aria-hidden />, run: go(MODULES[k].href), group: 'Ir a' }; });
    const make = (Object.keys(ENTITIES) as EntityKey[]).map((k): Item => ({ id: `n-${k}`, label: ENTITIES[k].newLabel, icon: <Plus size={15} aria-hidden />, run: () => { onClose(); create(k); }, group: 'Crear' }));
    const other: Item[] = [{ id: 'theme', label: `Usar tema ${theme === 'dark' ? 'claro' : 'oscuro'}`, icon: <SunMoon size={15} aria-hidden />, run: () => { setTheme(theme === 'dark' ? 'light' : 'dark'); onClose(); }, group: 'Ajustes' }];
    const match = (i: Item) => !f || fold(i.label).includes(f);
    const hits = f.length >= 2 && found.q === text ? found.hits.map((h): Item => ({ id: h.id, label: h.title, hint: h.kind, icon: <Search size={15} aria-hidden />, run: go(h.href), group: 'Resultados' })) : [];
    const ask: Item[] = f ? [{ id: 'ask', label: `Preguntar a KIRIKI: «${text}»`, icon: <MessageSquareText size={15} aria-hidden />, run: go(`/asistente?texto=${encodeURIComponent(text)}`), group: 'Asistente' }] : [];
    return [...pages.filter(match), ...hits, ...make.filter(match).slice(0, f ? 20 : 6), ...other.filter(match), ...ask];
  }, [text, found, theme, setTheme, onClose, router, create]);
  const on = Math.min(at, items.length - 1);
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [on]);

  return (
    <>
      <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-line px-4">
        {searching ? <LoaderCircle size={16} className="animate-spin text-text-3" aria-hidden /> : <Search size={16} aria-hidden className="text-text-3" />}
        <input autoFocus role="combobox" aria-expanded aria-controls="paleta" aria-activedescendant={items[on] ? `p-${items[on].id}` : undefined} value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} placeholder="Busca un registro, una pantalla o una acción" aria-label="Buscar o ejecutar"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt((on + 1) % items.length); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAt((on - 1 + items.length) % items.length); }
            if (e.key === 'Enter') { e.preventDefault(); items[on]?.run(); }
          }} className="h-full min-w-0 flex-1 bg-transparent text-base outline-none" />
      </div>
      <div ref={list} id="paleta" role="listbox" aria-label="Resultados" className="max-h-[min(420px,60vh)] overflow-y-auto p-1.5">
        {items.map((i, n) => (
          <div key={i.id}>
            {items[n - 1]?.group !== i.group && <p className="px-2.5 pt-2 pb-1 text-2xs text-text-3">{i.group}</p>}
            <div id={`p-${i.id}`} role="option" aria-selected={n === on} onMouseMove={() => { if (n !== on) setAt(n); }} onClick={i.run} className={clsx('flex min-h-9 cursor-pointer items-center gap-2.5 rounded-sm px-2.5 text-sm', n === on ? 'bg-raised' : 'text-text-2')}>
              <span className="text-text-3">{i.icon}</span><span className="min-w-0 flex-1 truncate">{i.label}</span>
              {n === on ? <CornerDownLeft size={13} aria-hidden className="text-text-3" /> : i.hint && <span className="text-xs text-text-3">{i.hint}</span>}
            </div>
          </div>
        ))}
        {!items.length && <p className="px-3 py-6 text-center text-sm text-text-2">Nada coincide con «{text}».</p>}
      </div>
    </>
  );
}
