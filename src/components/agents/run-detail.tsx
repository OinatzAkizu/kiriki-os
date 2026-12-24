'use client';
import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { number } from '@/domain/format';
import { agentName } from '@/domain/modules';
import { formatDateTime } from '@/domain/time';
import type { RunView, StepView } from '@/server/services/runs';
import { RunCard, RunStatus, seconds, StepIcon } from '../chat/run';
import { isActive, RUN_STATUS, TRIGGERS } from '../chat/run-status';
import { useRecords } from '../records/provider';
import { Section, Sheetlike } from '../ui/display';

const flat = (r: RunView, depth = 0): { run: RunView; depth: number }[] => [{ run: r, depth }, ...r.children.flatMap((c) => flat(c, depth + 1))];
const BAR: Record<string, string> = { done: 'bg-series-1', running: 'bg-info animate-pulse', waiting: 'bg-warn', failed: 'bg-neg', rejected: 'bg-text-3', cancelled: 'bg-text-3' };

export function RunDetail({ initial }: { initial: RunView }) {
  const router = useRouter();
  const { tz } = useRecords();
  const [run, setRun] = useState(initial);
  const [now, setNow] = useState(() => new Date(initial.finishedAt ?? initial.createdAt).getTime());
  const active = isActive(run.status);
  const refresh = useCallback(() => router.refresh(), [router]);
  useEffect(() => {
    if (!active) return;
    const es = new EventSource(`/api/runs/${run.id}/stream`);
    es.onmessage = (e: MessageEvent<string>) => { const r = JSON.parse(e.data) as RunView; setRun(r); if (!isActive(r.status)) { es.close(); refresh(); } };
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => { es.close(); clearInterval(id); };
  }, [run.id, active, refresh]);

  const all = flat(run);
  const start = new Date(run.createdAt).getTime();
  const end = Math.max(start + 1, run.finishedAt ? new Date(run.finishedAt).getTime() : now, ...all.flatMap(({ run: r }) => r.steps.map((s) => new Date(s.finishedAt ?? s.startedAt).getTime())));
  const at = (iso: string) => ((new Date(iso).getTime() - start) / (end - start)) * 100;
  const steps = all.flatMap(({ run: r, depth }) => r.steps.map((s) => ({ s, depth, agent: r.agentKey }))).sort((a, b) => a.s.startedAt.localeCompare(b.s.startedAt));
  const tokens = all.reduce((a, { run: r }) => ({ i: a.i + r.inputTokens, o: a.o + r.outputTokens }), { i: 0, o: 0 });
  const facts: [string, string][] = [
    ['Agente', agentName(run.agentKey)], ['Origen', TRIGGERS[run.trigger] ?? run.trigger], ['Inicio', formatDateTime(new Date(run.createdAt), tz)], ['Duración', run.finishedAt ? seconds(run.createdAt, run.finishedAt) : 'En curso'], ['Modelo', run.model ?? 'Sin IA'], ...(tokens.i ? [['Tokens', `${number(tokens.i, 0)} de entrada, ${number(tokens.o, 0)} de salida`] as [string, string]] : []), ...(run.tainted ? [['Contenido externo', 'Ha leído documentos'] as [string, string]] : []),
  ];

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <Sheetlike><div className="p-4"><RunCard run={run} standalone /></div></Sheetlike>
        <Sheetlike><Section title="Cronología" note={steps.length ? 'En orden de inicio' : undefined}>
          {steps.length ? <ol className="divide-y divide-line">{steps.map(({ s, agent }) => <Row key={s.id} s={s} agent={agent} left={at(s.startedAt)} width={s.finishedAt ? at(s.finishedAt) - at(s.startedAt) : 100 - at(s.startedAt)} />)}</ol> : <p className="py-1 text-sm text-text-2">{active ? 'El agente aún no ha usado herramientas.' : 'Respondió sin usar herramientas.'}</p>}
        </Section></Sheetlike>
      </div>
      <Sheetlike className="hairline-grid">
        <Section title="Detalles" action={<RunStatus status={run.status} />}><dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">{facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-text-2">{k}</dt><dd className={clsx('text-right break-words', k === 'Modelo' && 'font-mono text-xs leading-5')}>{v}</dd></div>)}</dl></Section>
        {run.children.length > 0 && <Section title="Agentes que han intervenido"><Graph root={run} /></Section>}
      </Sheetlike>
    </div>
  );
}

function Row({ s, agent, left, width }: { s: StepView; agent: string; left: number; width: number }) {
  return (
    <li className="grid items-center gap-x-4 gap-y-1 py-2 md:grid-cols-[minmax(0,1fr)_220px]">
      <div className="flex min-w-0 items-start gap-2"><span className="mt-[3px]"><StepIcon s={s} /></span><div className="min-w-0"><p className="truncate text-sm">{s.kind === 'note' ? 'Comentario' : s.label} <span className="text-text-3">{agentName(agent)}</span></p>{(s.error ?? s.summary) && <p className={clsx('line-clamp-2 text-xs', s.error ? 'text-neg' : 'text-text-2')}>{s.error ?? s.summary}</p>}</div></div>
      <div className="flex items-center gap-2"><div className="relative h-2 flex-1 rounded-full bg-raised" aria-hidden><span className={clsx('absolute inset-y-0 min-w-1 rounded-full', BAR[s.status])} style={{ left: `${Math.min(98, left)}%`, width: `${Math.max(1, width)}%` }} /></div><span className="num w-12 text-right font-mono text-2xs text-text-3">{seconds(s.startedAt, s.finishedAt) || '…'}</span></div>
    </li>
  );
}

/** Quién ha pedido trabajo a quién. */
function Graph({ root }: { root: RunView }) {
  const nodes: { r: RunView; x: number; y: number; from?: { x: number; y: number } }[] = [];
  let row = 0;
  const place = (r: RunView, depth: number): { x: number; y: number } => {
    const kids = r.children.map((c) => ({ c, p: place(c, depth + 1) }));
    const y = kids.length ? (kids[0]!.p.y + kids.at(-1)!.p.y) / 2 : (row += 1) * 52 - 44;
    const p = { x: depth * 172, y };
    kids.forEach(({ c }) => { nodes.find((n) => n.r.id === c.id)!.from = p; });
    nodes.push({ r, ...p });
    return p;
  };
  place(root, 0);
  const W = 148;
  const H = 40;
  const [w, h] = [Math.max(...nodes.map((n) => n.x)) + W + 2, row * 52];
  const TONE: Record<string, string> = { pos: 'var(--pos)', neg: 'var(--neg)', warn: 'var(--warn)', info: 'var(--info)', muted: 'var(--text-3)' };
  return (
    <div className="overflow-x-auto pt-1">
      <svg width={w} height={h} role="img" aria-label={`${agentName(root.agentKey)} ha delegado en ${root.children.map((c) => agentName(c.agentKey)).join(', ')}`}>
        {nodes.map((n) => n.from && <path key={`e${n.r.id}`} d={`M${n.from.x + W},${n.from.y + H / 2}C${n.from.x + W + 14},${n.from.y + H / 2} ${n.x - 14},${n.y + H / 2} ${n.x},${n.y + H / 2}`} fill="none" stroke="var(--line-strong)" />)}
        {nodes.map((n) => { const st = RUN_STATUS[n.r.status]; return (
          <a key={n.r.id} href={`/ejecuciones/${n.r.id}`}><title>{n.r.input}</title><rect x={n.x + 0.5} y={n.y + 0.5} width={W} height={H - 1} rx="6" fill="var(--raised)" stroke="var(--line)" /><circle cx={n.x + 12} cy={n.y + 14} r="3" fill={TONE[st?.tone ?? 'muted']} /><text x={n.x + 22} y={n.y + 18} fontSize="12" fontWeight="510" fill="var(--text)">{agentName(n.r.agentKey)}</text><text x={n.x + 22} y={n.y + 32} fontSize="11" fill="var(--text-2)">{st?.label}</text></a>
        ); })}
      </svg>
    </div>
  );
}
