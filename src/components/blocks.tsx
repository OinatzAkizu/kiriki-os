'use client';
import clsx from 'clsx';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import type { Block } from '@/domain/blocks';
import { ColumnChart, LineChart, RankBars } from './charts/charts';
import { isNumeric, show } from './format';
import { TONE_TEXT } from './ui/display';

/** Pinta los resultados estructurados de herramientas e informes. */
export function BlockView({ block: b, currency }: { block: Block; currency: string }) {
  return (
    <section className="min-w-0 rounded-md border border-line bg-panel">
      <header className="flex min-h-9 items-center gap-2 px-3 pt-1.5">
        <h3 className="min-w-0 flex-1 text-sm">{b.title}</h3>
        {b.href && <Link href={b.href} className="hit flex shrink-0 items-center gap-0.5 rounded-sm text-xs text-text-2 hover:text-text">Abrir<ArrowUpRight size={12} aria-hidden /><span className="sr-only"> {b.title}</span></Link>}
      </header>
      <div className="px-3 pt-1 pb-3">
        {b.type === 'metrics' && (
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-x-4 gap-y-3">
            {b.items.map((i) => <div key={i.label} className="min-w-0"><dt className="text-xs text-text-2">{i.label}</dt><dd className={clsx('text-lg font-[560] tracking-[-0.01em]', i.tone && TONE_TEXT[i.tone])}>{show(i.value, i.format, currency)}</dd>{i.note && <dd className="text-xs text-text-3">{i.note}</dd>}</div>)}
          </dl>
        )}
        {b.type === 'table' && (b.rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr>{b.columns.map((c) => <th key={c.key} scope="col" className={clsx('py-1.5 pr-4 font-[510] whitespace-nowrap text-text-2 last:pr-0', isNumeric(c.format) ? 'text-right' : 'text-left')}>{c.label}</th>)}</tr></thead>
              <tbody>{b.rows.map((r, i) => <tr key={i} className="border-t border-line">{b.columns.map((c) => <td key={c.key} className={clsx('max-w-64 py-1.5 pr-4 last:pr-0', isNumeric(c.format) ? 'num text-right whitespace-nowrap' : c.format === 'date' ? 'whitespace-nowrap' : 'min-w-20 break-words', c.format === 'moneySigned' && typeof r[c.key] === 'number' && (Number(r[c.key]) < 0 ? 'text-neg' : Number(r[c.key]) > 0 ? 'text-pos' : ''))}>{show(r[c.key], c.format, currency)}</td>)}</tr>)}</tbody>
            </table>
            {b.more ? <p className="pt-2 text-xs text-text-3">Y {b.more} más.</p> : null}
          </div>
        ) : <p className="text-sm text-text-3">Sin datos.</p>)}
        {b.type === 'line' && <LineChart points={b.points} format={b.format} currency={currency} label={b.title} height={170} />}
        {b.type === 'bars' && (b.format === 'moneySigned' ? <ColumnChart groups={b.bars.map((x) => ({ label: x.label, values: [x.value] }))} series={[b.title]} format={b.format} currency={currency} label={b.title} height={170} bySign /> : <RankBars {...b} currency={currency} />)}
        {b.type === 'list' && (b.items.length ? (
          <ul className="divide-y divide-line">
            {b.items.map((i, k) => <li key={k} className="py-1.5 text-sm">{i.href ? <Link href={i.href} className="hover:underline">{i.text}</Link> : i.text}{i.detail && <p className={clsx('text-xs', i.tone && i.tone !== 'muted' ? TONE_TEXT[i.tone] : 'text-text-2')}>{i.detail}</p>}</li>)}
          </ul>
        ) : <p className="text-sm text-text-3">Nada que mostrar.</p>)}
        {b.type === 'record' && <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">{b.fields.map((f) => <div key={f.label} className="contents"><dt className="text-text-2">{f.label}</dt><dd className="break-words whitespace-pre-line">{f.value}</dd></div>)}</dl>}
      </div>
    </section>
  );
}
