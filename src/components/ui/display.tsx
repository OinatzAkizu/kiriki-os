import clsx from 'clsx';
import { ArrowUpRight, CircleAlert } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Tone } from '@/domain/blocks';

export const TONE_TEXT: Record<Tone, string> = { pos: 'text-pos', neg: 'text-neg', info: 'text-info', warn: 'text-warn', muted: 'text-text-3' };
const TONE_BG: Record<Tone, string> = { pos: 'bg-pos', neg: 'bg-neg', info: 'bg-info', warn: 'bg-warn', muted: 'bg-text-3' };

/** Estado: un punto de color y siempre su texto. */
export function Status({ tone = 'muted', children, live, className }: { tone?: Tone; children: ReactNode; live?: boolean; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-text-2', className)}>
      <span aria-hidden className={clsx('size-1.5 shrink-0 rounded-full', TONE_BG[tone], live && 'animate-pulse')} />{children}
    </span>
  );
}

export function Section({ title, href, action, children, className, bodyClass, note }: { title?: ReactNode; href?: string; action?: ReactNode; children: ReactNode; className?: string; bodyClass?: string; note?: ReactNode }) {
  return (
    <section className={clsx('min-w-0 bg-panel', className)}>
      {title && (
        <header className="flex min-h-10 items-center gap-x-2 px-4 pt-2 max-sm:flex-wrap">
          <h2 className="min-w-0 truncate text-sm">
            {href ? <Link href={href} className="hit group/h inline-flex items-center gap-1 rounded-sm hover:text-mark">{title}<ArrowUpRight size={13} aria-hidden className="text-text-3 group-hover/h:text-mark pointer-fine:not-group-hover/h:opacity-0" /></Link> : title}
          </h2>
          {note && <span className="min-w-0 shrink-[999] truncate text-xs text-text-3 max-sm:order-1 max-sm:whitespace-normal">{note}</span>}
          {action && <div className="ml-auto flex shrink-0 items-center gap-1">{action}</div>}
        </header>
      )}
      <div className={clsx(bodyClass ?? 'px-4 pt-1 pb-4')}>{children}</div>
    </section>
  );
}
/** Marco exterior: agrupa secciones separadas por líneas, no por tarjetas. */
export const Sheetlike = ({ children, className }: { children: ReactNode; className?: string }) => <div className={clsx('overflow-hidden rounded-lg border border-line', !className?.includes('hairline-grid') && 'bg-panel', className)}>{children}</div>;

export function Progress({ value, label, tone = 'mark', marker }: { value: number; label: string; tone?: 'mark' | 'warn' | 'neg' | 'pos'; marker?: number | null }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  const color = { mark: 'bg-mark', warn: 'bg-warn', neg: 'bg-neg', pos: 'bg-pos' }[tone];
  return (
    <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="relative h-1.5 rounded-full bg-raised">
      <div className={clsx('h-full rounded-full', color)} style={{ width: `${pct}%` }} />
      {marker !== undefined && marker !== null && <span aria-hidden title="Plazo consumido" className="absolute -inset-y-0.5 w-0.5 rounded-full bg-text-2" style={{ left: `calc(${Math.min(100, marker * 100)}% - 1px)` }} />}
    </div>
  );
}

export function Empty({ title, children, action, compact }: { title: string; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={clsx('flex flex-col gap-1', compact ? 'items-start py-3' : 'mx-auto max-w-md items-center px-6 py-14 text-center')}>
      <p className="text-sm font-[510]">{title}</p>
      {children && <p className="text-sm text-text-2">{children}</p>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
export function ErrorNote({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-md border border-neg/40 bg-neg/8 px-3 py-2 text-sm">
      <CircleAlert size={16} aria-hidden className="mt-0.5 shrink-0 text-neg" /><div className="min-w-0 flex-1 break-words">{children}</div>{action}
    </div>
  );
}
export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={clsx('animate-pulse rounded-sm bg-raised', className)} />;

/** Cabecera de cifras de un módulo: una tira separada por líneas. */
export function Figures({ items }: { items: { label: string; value: ReactNode; note?: ReactNode; tone?: Tone; href?: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-px bg-panel md:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
      {items.map((i) => (
        <div key={i.label} className="min-w-0 px-4 py-3 shadow-[0_0_0_1px_var(--line)]">
          <dt className="truncate text-xs text-text-2">{i.href ? <Link href={i.href} className="hover:text-text hover:underline">{i.label}</Link> : i.label}</dt>
          <dd className={clsx('mt-0.5 truncate text-xl font-[560] tracking-[-0.015em]', i.tone && TONE_TEXT[i.tone])}>{i.value}</dd>
          {i.note && <dd className="mt-0.5 text-xs text-text-3">{i.note}</dd>}
        </div>
      ))}
    </dl>
  );
}
