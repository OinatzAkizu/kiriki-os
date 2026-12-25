import clsx from 'clsx';
import Link from 'next/link';
import type { ReactNode } from 'react';

export interface Tab { key: string; label: string; count?: number }

/** Cabecera común de todos los módulos: título, vistas y acciones. */
export function Page({ title, tabs, view, base, actions, children, back }: { title: string; tabs?: Tab[]; view?: string; base?: string; actions?: ReactNode; children: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mx-auto max-w-[1440px]">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 md:gap-x-6 px-4 pt-4 md:px-6">
        <div className="min-w-0">
          {back && <Link href={back.href} className="rounded-sm text-xs text-text-2 hover:text-text hover:underline">{back.label}</Link>}
          <h1 className="truncate text-xl tracking-[-0.015em]">{title}</h1>
        </div>
        {actions && <div className="page-actions ml-auto flex items-center gap-2 md:flex-wrap">{actions}</div>}
        {tabs && (
          <nav aria-label={`Vistas de ${title}`} className="-mx-4 flex w-[calc(100%+32px)] gap-1 overflow-x-auto border-b border-line px-4 md:-mx-6 md:w-[calc(100%+48px)] md:px-6">
            {tabs.map((t, i) => <Link key={t.key} href={i ? `${base}?vista=${t.key}` : base!} aria-current={view === t.key ? 'page' : undefined} className={clsx('flex h-9 shrink-0 items-center gap-1.5 border-b-2 px-2 text-sm pointer-coarse:h-11', view === t.key ? 'border-mark font-[510]' : 'border-transparent text-text-2 hover:text-text')}>{t.label}{!!t.count && <span className="num text-xs text-text-3">{t.count}</span>}</Link>)}
          </nav>
        )}
      </header>
      <div className="space-y-4 p-4 md:px-6 md:pb-10">{children}</div>
    </div>
  );
}
export type Search = Promise<Record<string, string | string[] | undefined>>;
/** Parámetro de texto de la URL. */
export const param = async (s: Search, key: string): Promise<string | undefined> => { const v = (await s)[key]; return typeof v === 'string' ? v : undefined; };
export const viewOf = async (s: Search, tabs: Tab[]): Promise<string> => { const v = await param(s, 'vista'); return tabs.some((t) => t.key === v) ? v! : tabs[0]!.key; };
