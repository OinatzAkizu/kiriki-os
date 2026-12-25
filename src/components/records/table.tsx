'use client';
import clsx from 'clsx';
import { ArrowDown, ArrowUp, Download, Ellipsis, Pencil, Search, SlidersHorizontal, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Tone } from '@/domain/blocks';
import type { EntityKey } from '@/domain/entities';
import { fold, plural, type ValueFormat } from '@/domain/format';
import { dayIn, diffDays, formatDay, formatMonth, relativeDay, timeIn } from '@/domain/time';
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
  const { currency, edit, remove, patch, today, tz } = useRecords();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Record<string, string>>(() => Object.fromEntries(filters.flatMap((f) => (f.initial ? [[f.key, f.initial]] : []))));
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(0);
  const [options, setOptions] = useState(false);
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

  // En el móvil no cabe una tabla: cada fila pasa a ser una línea con su dato principal a la derecha y el resto debajo.
  const date = columns.find((c, i) => i > 0 && c.format === 'date' && !c.minor);
  const asList = !!entity || !!date;
  const figures = columns.filter((c, i) => i > 0 && !c.minor && isNumeric(c.format));
  const value = figures.find((c) => c.format === 'money' || c.format === 'moneySigned') ?? figures.at(-1);
  const extras = columns.filter((c, i) => i > 0 && !c.minor && c !== date && c !== value);
  const grouped = date && sort?.key === date.key ? date : undefined;
  const at = (r: TableRow, c: Column) => { const v = raw(r.cells[c.key]); if (typeof v !== 'string') return null; const full = v.length > 10; return { day: full ? dayIn(new Date(v), tz) : v, time: full ? timeIn(new Date(v), tz) : null }; };
  const shownRows = visible.slice(current * PAGE, (current + 1) * PAGE);
  // Con varias filas por día se agrupa por día; con pocas, por mes, para que no haya más títulos que datos.
  const days = grouped ? shownRows.map((r) => at(r, grouped)?.day ?? '') : [];
  const byDay = new Set(days).size * 1.7 <= days.length;
  const active = Object.values(picked).filter(Boolean).length;
  const tools = searchable || filters.length > 0 || !!toolbar || rows.length > 12;
  const line = (r: TableRow) => {
    const open = entity && r.record && !r.locked ? () => edit(entity, r.id, r.record!) : undefined;
    const first = r.cells[columns[0]!.key];
    const sub = first !== null && typeof first === 'object' ? first.sub : undefined;
    const title = first !== null && typeof first === 'object' ? (first.text ?? show(first.v, columns[0]!.format, currency)) : show(first ?? null, columns[0]!.format, currency);
    const when = date && at(r, date);
    const under = [when && (grouped && byDay ? when.time : `${relativeDay(when.day, today)}${when.time ? `, ${when.time}` : ''}`), sub].filter(Boolean).join(', ');
    const body = (
      <>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-base font-[510]">{title}</span>
          {(under || extras.length > 0) && <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2.5 text-xs text-text-2">{under && <span className="min-w-0 truncate">{under}</span>}{extras.map((c) => { const x = r.cells[c.key]; return raw(x) === null ? null : <span key={c.key}>{(c.format === 'number' || c.format === 'money') && `${c.label} `}{render(c, x !== null && typeof x === 'object' ? { ...x, sub: undefined, href: undefined } : x)}</span>; })}</span>}
        </span>
        {value && <span className="num shrink-0 text-right text-base whitespace-nowrap">{render(value, r.cells[value.key])}</span>}
      </>
    );
    const css = 'flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left';
    return (
      <li key={r.id} className={clsx(r.muted && 'text-text-3')}>
        {r.href ? <Link href={r.href} className={css}>{body}</Link> : open ? <button type="button" onClick={open} className={css}>{body}</button> : <div className={css}>{body}</div>}
        {entity && !!r.actions?.length && <div className="flex flex-wrap gap-2 px-4 pb-2.5">{r.actions.map((x) => <Button key={x.label} size="sm" onClick={() => void patch(entity, r.id, x.patch, x.done)}>{x.label}</Button>)}</div>}
      </li>
    );
  };
  const groups: { key: string; title: string | null; rows: TableRow[] }[] = [];
  for (const r of shownRows) {
    const day = grouped ? (at(r, grouped)?.day ?? '') : '';
    const key = byDay ? day : day.slice(0, 7);
    if (groups.at(-1)?.key !== key || !groups.length) groups.push({ key, title: !grouped ? null : !day ? 'Sin fecha' : byDay ? relativeDay(day, today) : formatMonth(key), rows: [] });
    groups.at(-1)!.rows.push(r);
  }

  return (
    <div>
      {tools && <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        {searchable && <div className="relative min-w-0 flex-1 sm:flex-none sm:w-52"><Search size={14} aria-hidden className="absolute top-1/2 left-2.5 -translate-y-1/2 text-text-3" /><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Filtrar" aria-label={`Filtrar ${label}`} className="input !pl-8" /></div>}
        {searchable && <Button className="md:hidden" icon={<SlidersHorizontal size={14} aria-hidden />} aria-expanded={options} onClick={() => setOptions(!options)}>{active ? `Opciones (${active})` : 'Opciones'}</Button>}
        <div className={clsx('flex basis-full flex-wrap items-center gap-2 md:contents', searchable && !options && 'max-md:hidden')}>
          {filters.map((f) => <select key={f.key} aria-label={f.label} value={picked[f.key] ?? ''} onChange={(e) => { setPicked({ ...picked, [f.key]: e.target.value }); setPage(0); }} className="input max-md:flex-1 max-md:basis-[40%] md:!w-auto md:max-w-44"><option value="">{f.label}</option>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>)}
          {asList && searchable && <select aria-label="Ordenar por" value={sort ? `${sort.key}:${sort.desc ? 1 : 0}` : ''} onChange={(e) => { const [key, d] = e.target.value.split(':'); setSort(key ? { key, desc: d === '1' } : null); setPage(0); }} className="input flex-1 basis-[40%] md:hidden">{!sort && <option value="">Orden habitual</option>}{columns.filter((c) => !c.minor).flatMap((c) => (isNumeric(c.format) ? [[1, 'de mayor a menor'], [0, 'de menor a mayor']] : c.format === 'date' ? [[1, 'lo último primero'], [0, 'lo más antiguo primero']] : [[0, 'de la A a la Z']]).map(([d, l]) => <option key={`${c.key}${d}`} value={`${c.key}:${d}`}>{c.label}: {l}</option>))}</select>}
          {toolbar}
          <span className="num ml-auto text-xs text-text-3">{visible.length === rows.length ? plural(rows.length, 'fila', 'filas') : `${visible.length} de ${rows.length}`}</span>
          <IconButton label="Exportar a CSV" side="left" onClick={csv}><Download size={15} aria-hidden /></IconButton>
        </div>
      </div>}
      {visible.length === 0 ? (
        <Empty title="Ningún resultado con estos filtros" action={<Button onClick={() => { setQ(''); setPicked({}); }}>Quitar filtros</Button>} />
      ) : <>
        <div className={clsx('relative overflow-x-auto', asList && 'max-md:hidden')}>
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
              {shownRows.map((r) => {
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
        {asList && <div aria-label={label} role="group" className="md:hidden">{groups.map((g, i) => <section key={`${g.key}${i}`} className="border-b border-line last:border-0">{g.title && <h3 className="bg-bg px-4 py-1.5 text-xs text-text-2 first-letter:uppercase">{g.title}{byDay && g.key && Math.abs(diffDays(today, g.key)) < 7 && <span className="font-normal text-text-3">, {formatDay(g.key, 'short')}</span>}</h3>}<ul className="divide-y divide-line">{g.rows.map(line)}</ul></section>)}</div>}
      </>}
      {pages > 1 && visible.length > 0 && (
        <nav aria-label="Páginas" className="num flex items-center justify-end gap-2 border-t border-line px-4 py-2 text-xs text-text-2">
          <span>{current * PAGE + 1}–{Math.min(visible.length, (current + 1) * PAGE)} de {visible.length}</span>
          <Button size="sm" disabled={!current} onClick={() => setPage(current - 1)}>Anterior</Button><Button size="sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Siguiente</Button>
        </nav>
      )}
    </div>
  );
}
