'use client';
import clsx from 'clsx';
import { useCallback, useId, useState, type ReactNode } from 'react';
import { compactMoney, number, percent, type ValueFormat } from '@/domain/format';
import { addDays, diffDays, formatDay, isDay } from '@/domain/time';
import { show } from '../format';

/** Mide el elemento mientras exista: un gráfico sin datos suficientes o visto como tabla no lo dibuja. */
function useWidth() {
  const [w, setW] = useState(0);
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const o = new ResizeObserver(([e]) => setW(Math.floor(e!.contentRect.width)));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Marcas redondas que cubren el rango. */
function ticks(min: number, max: number, n = 4): number[] {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v < max + step * 0.999; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}
/** Margen del eje: el que pide su etiqueta más larga, para que ninguna cifra salga cortada. */
const gutter = (tk: number[], f: ValueFormat, c: string) => Math.max(52, 14 + 6 * Math.max(...tk.map((v) => axis(v, f, c).length)));
const axis = (v: number, f: ValueFormat, c: string) => (f === 'money' || f === 'moneySigned' ? compactMoney(v, c) : f === 'percent' ? percent(v, 0) : number(v, 1));
const xLabel = (x: string, long = false) => (isDay(x) ? formatDay(x, long ? 'medium' : 'short') : x);

/** Alternativa en tabla para cada gráfico. */
export function ChartFrame({ label, table, children, legend }: { label: string; table: { head: string[]; rows: string[][] }; children: ReactNode; legend?: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <figure aria-label={label} className="min-w-0">
      <div className="mb-1 flex min-h-6 items-center gap-3">
        {legend}
        <button type="button" onClick={() => setAsTable(!asTable)} className="hit ml-auto rounded-sm px-1 text-xs text-text-3 hover:text-text">{asTable ? 'Ver gráfico' : 'Ver tabla'}</button>
      </div>
      {asTable ? (
        <div className="max-h-64 overflow-auto">
          <table className="num w-full text-xs">
            <thead><tr>{table.head.map((h, i) => <th key={h} className={clsx('sticky top-0 bg-panel py-1 font-[510] text-text-2', i ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, j) => <td key={j} className={clsx('py-1', j ? 'text-right' : 'text-left text-text-2')}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : children}
    </figure>
  );
}

function Tip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  return <div className="pointer-events-none absolute top-0 z-10 w-max rounded-sm bg-raised px-2 py-1 text-xs shadow-lift" style={x > width / 2 ? { right: width - x + 10 } : { left: x + 10 }}>{children}</div>;
}

export function LineChart({ points, format, currency, label, height = 200, zero }: { points: { x: string; y: number }[]; format: ValueFormat; currency: string; label: string; height?: number; zero?: boolean }) {
  const [ref, w] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  if (points.length < 2) return <p className="py-6 text-sm text-text-3">Hacen falta al menos dos fechas con datos para dibujar la evolución.</p>;
  const ys = points.map((p) => p.y);
  const tk = ticks(Math.min(...ys, ...(zero ? [0] : [])), Math.max(...ys, ...(zero ? [0] : [])));
  const [lo, hi] = [tk[0]!, tk.at(-1)!];
  const left = gutter(tk, format, currency);
  const plot = Math.max(10, w - left - 8);
  const h = height - 22;
  // Con fechas, la distancia en el eje es el tiempo transcurrido: un hueco de un mes se ve como un mes.
  const dated = points.every((p) => isDay(p.x));
  const span = dated ? diffDays(points[0]!.x, points.at(-1)!.x) || 1 : points.length - 1;
  const pos = points.map((p, i) => (dated ? diffDays(points[0]!.x, p.x) : i) / span);
  const X = (i: number) => left + pos[i]! * plot;
  const Y = (v: number) => 6 + (1 - (v - lo) / (hi - lo || 1)) * (h - 6);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const base = Y(Math.max(lo, Math.min(hi, 0)));
  // Las marcas del tiempo van a intervalos iguales, haya o no un dato ese día.
  let n = Math.max(2, Math.min(6, Math.floor(plot / 84), span + 1));
  while (span <= 14 && span % (n - 1)) n -= 1;
  const marks = Array.from({ length: n }, (_, k) => Math.round((k / (n - 1)) * span)).filter((v, k, a) => a.indexOf(v) === k)
    .map((v) => ({ x: left + (v / span) * plot, text: dated ? formatDay(addDays(points[0]!.x, v), 'short') : xLabel(points[v]!.x) }));
  const at = hover === null ? null : points[hover]!;
  const pick = (clientX: number, el: Element) => {
    const at = (clientX - el.getBoundingClientRect().left - left) / plot;
    setHover(pos.reduce((best, p, i) => (Math.abs(p - at) < Math.abs(pos[best]! - at) ? i : best), 0));
  };
  return (
    <ChartFrame label={label} table={{ head: ['Fecha', 'Valor'], rows: points.map((p) => [xLabel(p.x, true), show(p.y, format, currency)]).reverse() }}>
      <div ref={ref} className="relative" style={{ height }}>
        {w > 0 && (
          <svg width={w} height={height} role="img" aria-label={`${label}. De ${show(points[0]!.y, format, currency)} a ${show(points.at(-1)!.y, format, currency)}.`} tabIndex={0} className="block touch-pan-y rounded-sm"
            onPointerMove={(e) => pick(e.clientX, e.currentTarget)} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)} onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setHover(points.length - 1); }}
            onKeyDown={(e) => { if (e.key === 'ArrowLeft') setHover((i) => Math.max(0, (i ?? points.length) - 1)); if (e.key === 'ArrowRight') setHover((i) => Math.min(points.length - 1, (i ?? -1) + 1)); }}>
            <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--mark)" stopOpacity="0.14" /><stop offset="1" stopColor="var(--mark)" stopOpacity="0.02" /></linearGradient></defs>
            {tk.map((v) => <g key={v}><line x1={left} x2={w - 8} y1={Y(v)} y2={Y(v)} stroke={v === 0 ? 'var(--line-strong)' : 'var(--line)'} /><text x={left - 8} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="var(--text-3)" className="num">{axis(v, format, currency)}</text></g>)}
            <path d={`${line}L${X(points.length - 1)},${base}L${X(0)},${base}Z`} fill={`url(#${id})`} />
            <path d={line} fill="none" stroke="var(--mark)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {marks.map((m, k) => <text key={k} x={m.x} y={height - 4} fontSize="11" fill="var(--text-3)" textAnchor={k === 0 ? 'start' : k === marks.length - 1 ? 'end' : 'middle'}>{m.text}</text>)}
            {at && hover !== null && <g><line x1={X(hover)} x2={X(hover)} y1={6} y2={h} stroke="var(--line-strong)" /><circle cx={X(hover)} cy={Y(at.y)} r="4" fill="var(--mark)" stroke="var(--panel)" strokeWidth="2" /></g>}
          </svg>
        )}
        {at && hover !== null && <Tip x={X(hover)} width={w}><div className="text-text-2">{xLabel(at.x, true)}</div><div className="num font-[560]">{show(at.y, format, currency)}</div></Tip>}
      </div>
    </ChartFrame>
  );
}

const bar = (x: number, y0: number, y1: number, w: number) => {
  const r = Math.min(4, w / 2, Math.abs(y1 - y0));
  const s = y1 < y0 ? 1 : -1;
  return `M${x},${y0}V${y1 + r * s}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r * s}V${y0}Z`;
};

/** Columnas agrupadas. Con una sola serie el color puede indicar el signo. */
export function ColumnChart({ groups, series, format, currency, label, height = 200, bySign }: { groups: { label: string; values: number[] }[]; series: string[]; format: ValueFormat; currency: string; label: string; height?: number; bySign?: boolean }) {
  const [ref, w] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const all = groups.flatMap((g) => g.values);
  if (!all.length || all.every((v) => v === 0)) return <p className="py-6 text-sm text-text-3">Sin datos en este periodo.</p>;
  const tk = ticks(Math.min(0, ...all), Math.max(0, ...all));
  const [lo, hi] = [tk[0]!, tk.at(-1)!];
  const left = gutter(tk, format, currency);
  const plot = Math.max(10, w - left - 8);
  const h = height - 22;
  const Y = (v: number) => 6 + (1 - (v - lo) / (hi - lo || 1)) * (h - 6);
  const slot = plot / groups.length;
  const bw = Math.min(24, Math.max(3, (slot * 0.66 - (series.length - 1) * 2) / series.length));
  const color = (v: number, s: number) => (bySign ? (v < 0 ? 'var(--neg)' : 'var(--pos)') : `var(--series-${s + 1})`);
  const every = Math.ceil(groups.length / Math.max(1, Math.floor(plot / 56)));
  return (
    <ChartFrame label={label} table={{ head: ['', ...series], rows: groups.map((g) => [g.label, ...g.values.map((v) => show(v, format, currency))]) }}
      legend={series.length > 1 && <div className="flex gap-3">{series.map((s, i) => <span key={s} className="flex items-center gap-1.5 text-xs text-text-2"><span aria-hidden className="size-2 rounded-[2px]" style={{ background: `var(--series-${i + 1})` }} />{s}</span>)}</div>}>
      <div ref={ref} className="relative" style={{ height }}>
        {w > 0 && (
          <svg width={w} height={height} role="img" aria-label={label} className="block touch-pan-y" onPointerLeave={() => setHover(null)} onPointerMove={(e) => { const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - left) / slot); setHover(i >= 0 && i < groups.length ? i : null); }}>
            {tk.map((v) => <g key={v}><line x1={left} x2={w - 8} y1={Y(v)} y2={Y(v)} stroke={v === 0 ? 'var(--line-strong)' : 'var(--line)'} /><text x={left - 8} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="var(--text-3)" className="num">{axis(v, format, currency)}</text></g>)}
            {groups.map((g, i) => {
              const x0 = left + slot * i + (slot - bw * series.length - 2 * (series.length - 1)) / 2;
              return (
                <g key={i} opacity={hover === null || hover === i ? 1 : 0.45}>
                  {g.values.map((v, s) => v !== 0 && <path key={s} d={bar(x0 + s * (bw + 2), Y(0), Y(v), bw)} fill={color(v, s)} />)}
                  {i % every === 0 && <text x={left + slot * (i + 0.5)} y={height - 4} textAnchor="middle" fontSize="11" fill="var(--text-3)">{g.label}</text>}
                  <rect x={left + slot * i} y={0} width={slot} height={h} fill="transparent" onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)} />
                </g>
              );
            })}
          </svg>
        )}
        {hover !== null && groups[hover] && <Tip x={left + slot * (hover + 0.5)} width={w}><div className="text-text-2">{groups[hover].label}</div>{groups[hover].values.map((v, s) => <div key={s} className="num flex justify-between gap-4"><span className="text-text-2">{series[s]}</span><span className="font-[560]">{show(v, format, currency)}</span></div>)}</Tip>}
      </div>
    </ChartFrame>
  );
}

/** Barras horizontales con su valor: el orden y la longitud bastan, no hace falta eje. */
export function RankBars({ bars, format, currency }: { bars: { label: string; value: number }[]; format: ValueFormat; currency: string }) {
  const max = Math.max(...bars.map((b) => Math.abs(b.value)), 0);
  if (!bars.length) return <p className="py-4 text-sm text-text-3">Sin datos en este periodo.</p>;
  return (
    <ul className="space-y-2">
      {bars.map((b, i) => (
        <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs">
          <span className="truncate text-text-2">{b.label}</span><span className="num">{show(b.value, format, currency)}</span>
          <span aria-hidden className="col-span-2 mt-1 h-1.5 rounded-full bg-raised"><span className={clsx('block h-full rounded-full', b.value < 0 ? 'bg-neg' : 'bg-series-1')} style={{ width: `${max ? (Math.abs(b.value) / max) * 100 : 0}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}
