'use client';
import clsx from 'clsx';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button, IconButton } from './button';

/** <dialog> nativo: atrapa el foco, cierra con Escape y devuelve el foco al salir. */
export function Overlay({ kind, open, onClose, label, labelledBy, tall, children }: { kind: 'sheet' | 'modal' | 'palette' | 'drawer'; /** En el móvil ocupa todo el alto disponible */ tall?: boolean; open: boolean; onClose: () => void; label?: string; labelledBy?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      const back = document.activeElement as HTMLElement | null;
      d.showModal();
      document.documentElement.style.overflow = 'hidden';
      return () => {
        document.documentElement.style.overflow = '';
        d.close();
        back?.focus?.({ preventScroll: true });
      };
    }
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={ref} className={clsx('overlay', kind, tall && 'tall')} aria-label={label} aria-labelledby={labelledBy}
      onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={clsx('flex h-full flex-col overflow-hidden bg-panel shadow-lift', kind === 'modal' && 'max-h-[calc(100dvh-32px)] rounded-lg', kind === 'palette' && 'rounded-lg')}>{open && children}</div>
    </dialog>
  );
}

export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const id = useId();
  return (
    <Overlay kind="sheet" open={open} onClose={onClose} labelledBy={id}>
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line pr-2 pl-5">
        <h2 id={id} className="min-w-0 flex-1 truncate text-base">{title}</h2>
        <IconButton label="Cerrar" side="left" onClick={onClose}><X size={16} aria-hidden /></IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      {footer && <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-5 py-3 max-sm:pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</footer>}
    </Overlay>
  );
}

export function ConfirmDialog({ open, title, children, confirm, danger = true, onConfirm, onClose }: { open: boolean; title: string; children: ReactNode; confirm: string; danger?: boolean; onConfirm: () => Promise<void> | void; onClose: () => void }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  return (
    <Overlay kind="modal" open={open} onClose={onClose} labelledBy={id}>
      <div className="p-5">
        <h2 id={id} className="text-base">{title}</h2>
        <div className="mt-1.5 text-sm text-text-2">{children}</div>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={onClose} autoFocus>Cancelar</Button>
          <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); } }}>{confirm}</Button>
        </div>
      </div>
    </Overlay>
  );
}
