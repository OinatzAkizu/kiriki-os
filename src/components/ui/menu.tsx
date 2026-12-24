'use client';
import clsx from 'clsx';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export interface MenuItem { label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; detail?: string }

/** Menú con flechas, Inicio/Fin y Escape. Se coloca con posición fija para no quedar recortado en tablas. */
export function Menu({ trigger, items, label }: { trigger: (p: { onClick: (e: React.MouseEvent) => void; 'aria-haspopup': 'menu'; 'aria-expanded': boolean; 'aria-controls'?: string }) => ReactNode; items: MenuItem[]; label: string }) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const root = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = (focus = true) => { setAt(null); if (focus) root.current?.querySelector('button')?.focus(); };

  useEffect(() => {
    if (!at) return;
    list.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    const out = (e: Event) => { if (!root.current?.contains(e.target as Node)) setAt(null); };
    const button = root.current?.querySelector('button');
    const y = button?.getBoundingClientRect().top;
    const gone = (e: Event) => { if (e.type === 'resize' || button?.getBoundingClientRect().top !== y) setAt(null); };
    document.addEventListener('pointerdown', out);
    window.addEventListener('resize', gone);
    window.addEventListener('scroll', gone, true);
    return () => { document.removeEventListener('pointerdown', out); window.removeEventListener('resize', gone); window.removeEventListener('scroll', gone, true); };
  }, [at]);

  const move = (e: React.KeyboardEvent) => {
    const all = [...(list.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: (i + 1) % all.length, ArrowUp: (i - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); all[to]?.focus(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    if (e.key === 'Tab') setAt(null);
  };

  return (
    <span ref={root} className="relative inline-flex" onClick={(e) => e.stopPropagation()}>
      {trigger({
        'aria-haspopup': 'menu', 'aria-expanded': !!at, 'aria-controls': at ? id : undefined,
        onClick: (e) => {
          if (at) { setAt(null); return; }
          const r = e.currentTarget.getBoundingClientRect();
          const height = items.length * 32 + 8;
          setAt({ top: r.bottom + height + 8 > window.innerHeight ? Math.max(8, r.top - height - 4) : r.bottom + 4, left: Math.max(8, Math.min(r.right - 208, window.innerWidth - 216)) });
        },
      })}
      {at && (
        <div ref={list} id={id} role="menu" aria-label={label} onKeyDown={move} style={at} className="fixed z-40 w-52 rounded-md bg-panel p-1 shadow-lift">
          {items.map((i) => (
            <button key={i.label} role="menuitem" type="button" onClick={() => { close(); i.onSelect(); }}
              className={clsx('flex min-h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-sm hover:bg-raised focus-visible:bg-raised focus-visible:outline-none', i.danger && 'text-neg')}>
              {i.icon}<span className="min-w-0 flex-1 truncate">{i.label}</span>{i.detail && <span className="text-xs text-text-3">{i.detail}</span>}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
