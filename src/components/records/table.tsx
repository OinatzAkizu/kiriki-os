'use client';
import clsx from 'clsx';
import { ArrowDown, ArrowUp, Download, Ellipsis, Pencil, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Tone } from '@/domain/blocks';
import type { EntityKey } from '@/domain/entities';
import { fold, plural, type ValueFormat } from '@/domain/format';
import { isNumeric, show } from '../format';
import { Button, IconButton } from '../ui/button';
import { Empty, Status, TONE_TEXT } from '../ui/display';
import { Menu, type MenuItem } from '../ui/menu';
import { useRecords } from './provider';

export type TCell = string | number | null | { v: string | number | null; text?: string; tone?: Tone; status?: boolean; sub?: string; href?: string };
export interface Column { key: string; label: string; format?: ValueFormat; /** Se oculta en pantallas estrechas */ minor?: boolean; mono?: boolean }
export interface TableRow { id: string; title: string; cells: Record<string, TCell>; record?: Record<string, unknown>; href?: string; locked?: string; muted?: boolean; actions?: { label: string; patch: Record<string, unknown>; done: string }[] }
export interface Filter { key: string; label: string; options: { value: string; label: string }[]; /** Valor con el que se abre la tabla */ initial?: string }

const raw = (c: TCell | undefined) => (c !== null && typeof c === 'object' ? c.v : (c ?? null));
const textOf = (c: TCell | undefined) => (c !== null && typeof c === 'object' ? `${c.text ?? c.v ?? ''} ${c.sub ?? ''}` : String(c ?? ''));
const PAGE = 25;

type Openable = { id: string; record?: Record<string, unknown>; locked?: string };
/** Un enlace con ?abrir=<id> lleva directamente al registro. */
function useOpenFromUrl(entity: EntityKey | undefined, rows: Openable[]) {
  const { edit } = useRecords();
  const target = useSearchParams().get('abrir');
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!target) { opened.current = null; return; }
    if (opened.current === target || !entity) return;
    const row = rows.find((r) => r.id === target);
    if (!row?.record || row.locked) return;
    opened.current = target;
    edit(entity, row.id, row.record);
    const url = new URL(window.location.href);
    url.searchParams.delete('abrir');
    window.history.replaceState(null, '', url);
  }, [target, rows, entity, edit]);
}
export function OpenFromUrl({ entity, rows }: { entity: EntityKey; rows: Openable[] }) {
  useOpenFromUrl(entity, rows);
  return null;
}

export function DataTable({ entity, columns, rows, filters = [], empty, label, searchable = true, sort: initialSort, toolbar }: {
  entity?: EntityKey; columns: Column[]; rows: TableRow[]; filters?: Filter[]; empty: ReactNode; label: string; searchable?: boolean; sort?: { key: string; desc: boolean }; toolbar?: ReactNode;
}) {
  const { currency, edit, remove, patch, today } = useRecords();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Record<string, string>>(() => Object.fromEntries(filters.flatMap((f) => (f.initial ? [[f.key, f.initial]] : []))));
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(0);
  useOpenFromUrl(entity, rows);

  const visible = useMemo(() => {
    const f = fold(q);
    const out = rows.filter((r) => (!f || fold(`${r.title} ${Object.values(r.cells).map(textOf).join(' ')}`).includes(f)) && Object.entries(picked).every(([k, v]) => !v || String(raw(r.cells[k])) === v));
    if (!sort) return out;
    const dir = sort.desc ? -1 : 1;
    return [...out].sort((a, b) => {
      const [x, y] = [raw(a.cells[sort.key]), raw(b.cells[sort.key])];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'es')) * dir;
    });
  }, [rows, q, picked, sort]);
  const pages = Math.max(1, Math.ceil(visible.length / PAGE));
  const current = Math.min(page, pages - 1);

  if (!rows.length) return <>{empty}</>;

  const csv = () => {
    // Se neutraliza lo que una hoja de cálculo interpretaría como fórmula.
    const cell = (v: unknown) => { const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? ''); return `"${(typeof v !== 'number' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`; };
    const body = [columns.map((c) => cell(c.label)), ...visible.map((r) => columns.map((c) => { const x = r.cells[c.key]; return cell(x !== null && typeof x === 'object' ? (typeof x.v === 'number' ? x.v : (x.text ?? x.v)) : x); }))].map((l) => l.join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff', body], { type: 'text/csv' }));
    a.download = `${fold(label).replace(/\W+/g, '-')}-${today}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const render = (c: Column, x: TCell | undefined) => {
    const o = x !== null && typeof x === 'object' ? x : { v: x ?? null } as Exclude<TCell, string | number | null>;
    const text = o.text ?? show(o.v, c.format, currency);
    const tone = o.tone ?? (c.format === 'moneySigned' || c.format === 'r' ? (typeof o.v === 'number' && o.v < 0 ? 'neg' : typeof o.v === 'number' && o.v > 0 ? 'pos' : undefined) : undefined);
    if (o.status) return <Status tone={o.tone}>{text}</Status>;
    return <><span className={clsx(tone && TONE_TEXT[tone])}>{o.href ? <Link href={o.href} onClick={(e) => e.stopPropagation()} className="hover:underline">{text}</Link> : text}</span>{o.sub && <span className="block truncate text-xs text-text-3">{o.sub}</span>}</>;
  };

  return (
    <div>
      {(searchable || filters.length > 0 || toolbar || rows.length > 12) && <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        {searchable && <div className="relative w-full sm:w-52"><Search size={14} aria-hidden className="absolute top-1/2 left-2.5 -translate-y-1/2 text-text-3" /><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Filtrar" aria-label={`Filtrar ${label}`} className="input pl-8" /></div>}
        {filters.map((f) => <select key={f.key} aria-label={f.label} value={picked[f.key] ?? ''} onChange={(e) => { setPicked({ ...picked, [f.key]: e.target.value }); setPage(0); }} className="input !w-auto max-w-44"><option value="">{f.label}</option>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>)}
        {toolbar}
        <span className="num ml-auto text-xs text-text-3">{visible.length === rows.length ? plural(rows.length, 'fila', 'filas') : `${visible.length} de ${rows.length}`}</span>
        <IconButton label="Exportar a CSV" side="left" onClick={csv}><Download size={15} aria-hidden /></IconButton>
      </div>}
      {visible.length === 0 ? (
        <Empty title="Ningún resultado con estos filtros" action={<Button onClick={() => { setQ(''); setPicked({}); }}>Quitar filtros</Button>} />
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full border-collapse text-sm" aria-label={label}>
            <thead>
              <tr className="border-b border-line text-left">
                {columns.map((c) => (
                  <th key={c.key} scope="col" aria-sort={sort?.key === c.key ? (sort.desc ? 'descending' : 'ascending') : undefined} className={clsx('h-8 px-1.5 sm:px-2 text-xs font-[510] whitespace-nowrap text-text-2 first:pl-4 last:pr-4', isNumeric(c.format) && 'text-right', c.minor && 'hidden lg:table-cell')}>
                    <button type="button" onClick={() => setSort(sort?.key === c.key ? { key: c.key, desc: !sort.desc } : { key: c.key, desc: isNumeric(c.format) || c.format === 'date' })} className={clsx('hit inline-flex items-center gap-1 rounded-sm hover:text-text', isNumeric(c.format) && 'flex-row-reverse')}>
                      {c.label}{sort?.key === c.key && (sort.desc ? <ArrowDown size={12} aria-hidden /> : <ArrowUp size={12} aria-hidden />)}
                    </button>
                  </th>
                ))}
                {entity && <th className="w-10"><span className="sr-only">Acciones</span></th>}
              </tr>
            </thead>
            <tbody>
              {visible.slice(current * PAGE, (current + 1) * PAGE).map((r) => {
                const open = entity && r.record && !r.locked ? () => edit(entity, r.id, r.record!) : undefined;
                const items: MenuItem[] = [
                  ...(r.actions ?? []).map((a) => ({ label: a.label, onSelect: () => void patch(entity!, r.id, a.patch, a.done) })),
                  ...(open ? [{ label: 'Editar', icon: <Pencil size={14} aria-hidden />, onSelect: open }, { label: 'Eliminar', icon: <Trash2 size={14} aria-hidden />, danger: true, onSelect: () => remove(entity!, r.id, r.title) }] : []),
                ];
                return (
                  <tr key={r.id} onClick={open} className={clsx('group border-b border-line last:border-0', open && 'cursor-pointer hover:bg-raised/60', r.muted && 'text-text-3')}>
                    {columns.map((c, i) => (
                      <td key={c.key} className={clsx('h-9 px-1.5 py-1.5 first:pl-4 last:pr-4 sm:px-2', isNumeric(c.format) ? 'num text-right whitespace-nowrap' : i === 0 ? 'max-w-36 min-w-28 sm:max-w-80' : 'max-w-56', c.format === 'date' && 'num sm:whitespace-nowrap', c.mono && 'font-mono text-xs', c.minor && 'hidden lg:table-cell')}>
                        {i === 0 && (open || r.href)
                          ? r.href ? <Link href={r.href} onClick={(e) => e.stopPropagation()} className="block rounded-sm font-[510] hover:underline">{render(c, r.cells[c.key])}</Link> : <button type="button" onClick={(e) => { e.stopPropagation(); open!(); }} className="block w-full rounded-sm text-left font-[510]">{render(c, r.cells[c.key])}</button>
                          : render(c, r.cells[c.key])}
                      </td>
                    ))}
                    {entity && <td className="w-10 pr-2 text-right">{items.length ? <Menu label={`Acciones de ${r.title}`} items={items} trigger={(p) => <button type="button" aria-label={`Acciones de ${r.title}`} {...p} className="grid size-7 place-items-center rounded-sm text-text-3 hover:bg-raised hover:text-text pointer-coarse:size-10"><Ellipsis size={16} aria-hidden /></button>} /> : r.locked ? <span title={r.locked} className="sr-only">{r.locked}</span> : null}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && visible.length > 0 && (
        <nav aria-label="Páginas" className="num flex items-center justify-end gap-2 border-t border-line px-4 py-2 text-xs text-text-2">
          <span>{current * PAGE + 1}–{Math.min(visible.length, (current + 1) * PAGE)} de {visible.length}</span>
          <Button size="sm" disabled={!current} onClick={() => setPage(current - 1)}>Anterior</Button><Button size="sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Siguiente</Button>
        </nav>
      )}
    </div>
  );
}
