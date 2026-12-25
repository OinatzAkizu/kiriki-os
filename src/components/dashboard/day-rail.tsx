'use client';
import clsx from 'clsx';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { timeIn } from '@/domain/time';

export interface RailItem { id: string; title: string; detail?: string; time: string; end?: string; href: string; kind: 'event' | 'match' | 'automation'; done?: boolean; clash?: boolean; /** Termina otro día */ overnight?: boolean }
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const KIND = { event: 'Evento', match: 'Partido', automation: 'Automatización' };
const LANE = 44;

/** El día en una línea: lo que ha pasado, lo que viene y por dónde vas. */
export function DayRail({ items, tz }: { items: RailItem[]; tz: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    o.observe(box.current!);
    const tick = () => setNow(timeIn(new Date(), tz));
    tick();
    const id = setInterval(tick, 30_000);
    return () => { o.disconnect(); clearInterval(id); };
  }, [tz]);

  const from = Math.min(7 * 60, ...items.map((i) => Math.floor(mins(i.time) / 60) * 60), ...(now ? [Math.floor(mins(now) / 60) * 60] : []));
  const to = 24 * 60;
  const X = (m: number) => ((m - from) / (to - from)) * width;
  // Cada compromiso ocupa la primera fila en la que cabe su etiqueta.
  const lanes: number[] = [];
  const placed = [...items].sort((a, b) => a.time.localeCompare(b.time)).map((i) => {
    const w = Math.max(168, X(i.overnight ? to : mins(i.end && i.end > i.time ? i.end : i.time)) - X(mins(i.time)));
    const x = Math.min(X(mins(i.time)), Math.max(0, width - w));
    let lane = lanes.findIndex((end) => end <= x);
    if (lane < 0) lane = lanes.push(0) - 1;
    lanes[lane] = x + w + 8;
    return { ...i, x, w, lane };
  });
  /** La hora actual lleva su propia etiqueta: la de la hora en punto que quedaría debajo no se pinta. */
  const covered = (x: number) => now !== null && (mins(now) >= 23 * 60 ? x > X(mins(now)) - 66 : x > X(mins(now)) - 24 && x < X(mins(now)) + 44);
  const step = width / ((to - from) / 60) < 44 ? 3 : 1;
  const past = (i: RailItem) => now !== null && (i.overnight ? false : (i.end ?? i.time) <= now);
  const ongoing = (i: RailItem) => now !== null && i.kind !== 'automation' && i.time <= now && !past(i);
  const note = (i: RailItem) => [ongoing(i) && 'En curso', past(i) && i.kind !== 'automation' && 'Terminado', i.clash && !past(i) ? 'se solapa con otro' : (i.detail ?? KIND[i.kind])].filter(Boolean).join(', ');

  return (
    <div ref={box} className="min-h-[74px]">
      {width > 0 && width < 620 ? (
        items.length ? <ol className="divide-y divide-line">{placed.map((i) => <li key={i.id}><Link href={i.href} className={clsx('flex items-baseline gap-3 py-2', past(i) && 'text-text-3', ongoing(i) && 'font-[510]')}><span className="num w-11 shrink-0 font-mono text-xs">{i.time}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm">{i.title}</span><span className="block truncate text-xs text-text-3">{note(i)}</span></span></Link></li>)}</ol> : <p className="py-3 text-sm text-text-2">No tienes nada con hora para hoy.</p>
      ) : width > 0 && (
        <div className="relative" style={{ height: 24 + Math.max(1, lanes.length) * LANE + 6 }}>
          {Array.from({ length: (to - from) / 60 + 1 }, (_, h) => h).filter((h) => h % step === 0).map((h) => <div key={h} className="absolute inset-y-0 border-l border-line" style={{ left: Math.min(width - 1, X(from + h * 60)) }}>{h * 60 + from < to && !covered(X(from + h * 60)) && <span className="num absolute top-0 left-1.5 font-mono text-2xs text-text-3">{String(h + from / 60).padStart(2, '0')}</span>}</div>)}
          {!items.length && <p className="absolute top-9 left-1.5 bg-panel pr-2 text-sm text-text-2">No tienes nada con hora para hoy.</p>}
          {placed.map((i) => (
            <Link key={i.id} href={i.href} title={`${i.time}${i.end ? `–${i.end}` : ''} ${i.title}`} className={clsx('absolute flex h-10 flex-col justify-center overflow-hidden rounded-sm border bg-raised px-2 hover:border-line-strong', i.clash && !past(i) ? 'border-warn' : ongoing(i) ? 'border-mark' : 'border-line', past(i) && 'opacity-60')} style={{ left: i.x, width: i.w, top: 24 + i.lane * LANE }}>
              <span className="truncate text-xs font-[510]">{i.title}</span>
              <span className="truncate text-2xs text-text-2"><span className="num font-mono">{i.time}</span> {note(i)}</span>
            </Link>
          ))}
          {now && <div aria-hidden className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-mark" style={{ left: X(mins(now)) }}><span className={`num absolute top-0 bg-mark px-1 font-mono text-2xs font-[560] text-bg ${mins(now) >= 23 * 60 ? 'right-0 rounded-l-[4px]' : 'left-0 rounded-r-[4px]'}`}>{now}</span></div>}
        </div>
      )}
    </div>
  );
}
