'use client';
import clsx from 'clsx';
import { Ban, Check, ChevronRight, CircleAlert, CirclePause, LoaderCircle, RotateCcw, Square, Waypoints, Wrench } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Block, Tone } from '@/domain/blocks';
import { plural } from '@/domain/format';
import { agentName } from '@/domain/modules';
import type { ApprovalView, RunView, StepView } from '@/server/services/runs';
import { api, useAction } from '../api';
import { BlockView } from '../blocks';
import { useRecords } from '../records/provider';
import { Button } from '../ui/button';
import { ErrorNote, Status } from '../ui/display';
import { Markdown } from './markdown';
import { isActive, RUN_STATUS } from './run-status';

export const RunStatus = ({ status }: { status: string }) => { const s = RUN_STATUS[status] ?? { label: status, tone: 'muted' as Tone }; return <Status tone={s.tone} live={s.live}>{s.label}</Status>; };
export const seconds = (a: string, b: string | null) => {
  if (!b) return '';
  const s = (new Date(b).getTime() - new Date(a).getTime()) / 1000;
  return s < 0.1 ? '<0,1 s' : `${s.toLocaleString('es-ES', { maximumFractionDigits: 1 })} s`;
};

export function StepIcon({ s }: { s: Pick<StepView, 'status' | 'kind'> }) {
  if (s.status === 'running') return <LoaderCircle size={14} aria-label="En curso" className="animate-spin text-info" />;
  if (s.status === 'waiting') return <CirclePause size={14} aria-label="En espera" className="text-warn" />;
  if (s.status === 'failed') return <CircleAlert size={14} aria-label="Con error" className="text-neg" />;
  if (s.status === 'rejected' || s.status === 'cancelled') return <Ban size={14} aria-label="No realizado" className="text-text-3" />;
  return <Check size={14} aria-label="Hecho" className="text-pos" />;
}

/** Decisión humana sobre una acción concreta: se muestra exactamente lo que se va a ejecutar. */
export function ApprovalCard({ a, onDone }: { a: ApprovalView; onDone?: () => void }) {
  const { run, busy } = useAction();
  const decide = (approve: boolean) => void run(async () => { await api(`/api/approvals/${a.id}`, 'POST', { approve }); onDone?.(); }, approve ? 'Aprobado. El agente continúa.' : 'Rechazado. No se ha hecho ningún cambio.');
  if (a.status !== 'pending') return <p className="text-xs text-text-2">{a.label}: {a.status === 'approved' ? 'lo aprobaste' : a.status === 'rejected' ? 'lo rechazaste' : 'cancelado'}.</p>;
  return (
    <section aria-label={`Aprobación pendiente: ${a.label}`} className="rounded-md border border-warn/50 bg-warn/6 p-3">
      <h3 className="text-sm">{agentName(a.agentKey)} quiere: {a.label.toLowerCase()}</h3>
      <p className="mt-1 text-sm break-words whitespace-pre-line text-text-2">{a.summary}</p>
      <p className="mt-1 text-xs text-text-3">{a.reason}</p>
      <div className="mt-3 flex gap-2"><Button variant="primary" size="sm" busy={busy} className="max-sm:!h-11 max-sm:flex-1 max-sm:!text-sm" onClick={() => decide(true)}>Aprobar</Button><Button size="sm" disabled={busy} className="max-sm:!h-11 max-sm:flex-1 max-sm:!text-sm" onClick={() => decide(false)}>Rechazar</Button></div>
    </section>
  );
}

const pendingOf = (r: RunView): ApprovalView[] => [...r.steps.flatMap((s) => (s.approval?.status === 'pending' ? [s.approval] : [])), ...r.children.flatMap(pendingOf)];
const blocksOf = (r: RunView): Block[] => [...r.steps.flatMap((s) => s.blocks), ...r.children.flatMap(blocksOf)];
const countOf = (r: RunView): number => r.steps.filter((s) => s.kind === 'tool').length + r.children.reduce((a, c) => a + countOf(c), 0);

export function Steps({ run, depth = 0 }: { run: RunView; depth?: number }) {
  return (
    <ol className={clsx('space-y-0.5', depth > 0 && 'mt-0.5 ml-[7px] border-l border-line pl-4')}>
      {run.steps.map((s) => {
        const child = run.children.find((c) => c.id === s.childRunId);
        return (
          <li key={s.id}>
            <details className="group/s">
              <summary className="flex min-h-7 items-center gap-2 rounded-sm text-sm hover:text-text">
                <StepIcon s={s} />
                <span className="min-w-0 flex-1 truncate text-text-2">{s.kind === 'note' ? s.summary : <><span className="text-text">{child ? agentName(child.agentKey) : s.label}</span>{s.summary && !child ? `: ${s.summary}` : child ? `: ${child.input}` : ''}</>}</span>
                <span className="num shrink-0 font-mono text-2xs text-text-3">{seconds(s.startedAt, s.finishedAt)}</span>
                <ChevronRight size={13} aria-hidden className="shrink-0 text-text-3 transition-transform group-open/s:rotate-90" />
              </summary>
              <div className="space-y-1 pb-2 pl-[22px] text-xs text-text-2">
                {s.kind === 'note' ? <p className="whitespace-pre-line">{s.summary}</p> : <>
                  {s.summary && <p className="whitespace-pre-line">{s.summary}</p>}{s.error && <p className="text-neg">{s.error}</p>}
                  {child?.output && <p className="line-clamp-6 whitespace-pre-line">{child.output}</p>}
                  {!!s.input && Object.keys(s.input as object).length > 0 && <pre className="max-h-40 overflow-auto rounded-sm bg-raised p-2 font-mono text-2xs whitespace-pre-wrap">{JSON.stringify(s.input, null, 1)}</pre>}
                </>}
              </div>
            </details>
            {child && <Steps run={child} depth={depth + 1} />}
          </li>
        );
      })}
    </ol>
  );
}

export function RunCard({ run, compact, standalone, onRetry, onChange }: { run: RunView; compact?: boolean; /** En la propia página de la ejecución */ standalone?: boolean; onRetry?: (runId: string) => void; onChange?: () => void }) {
  const { currency } = useRecords();
  const { run: act, busy } = useAction();
  const [all, setAll] = useState(false);
  const active = isActive(run.status);
  const tools = countOf(run);
  const blocks = blocksOf(run);
  const max = compact ? 1 : 2;
  const pending = pendingOf(run);
  const consulted = [...new Map(blocks.filter((b) => b.href).map((b) => [`${b.title}${b.href}`, b])).values()];
  const summary = [tools && plural(tools, 'herramienta', 'herramientas'), run.children.length && plural(run.children.length, 'agente consultado', 'agentes consultados')].filter(Boolean).join(', ');
  return (
    <article className="min-w-0 space-y-3" aria-busy={active}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-sm font-[560]">{agentName(run.agentKey)}</span>
        {active ? <RunStatus status={run.status} /> : run.trigger === 'direct' ? <span className="text-xs text-text-3">Consulta directa, sin IA</span> : run.status !== 'done' && <RunStatus status={run.status} />}
        {active && <Button size="sm" variant="ghost" busy={busy} icon={<Square size={11} aria-hidden />} className="ml-auto" onClick={() => void act(async () => { await api(`/api/runs/${run.id}/cancel`, 'POST'); onChange?.(); }, 'Ejecución cancelada.')}>Detener</Button>}
      </header>
      {run.steps.length > 0 && run.trigger !== 'direct' && (
        <details open={active || undefined} className="group/run rounded-md border border-line bg-panel px-3 py-1.5">
          <summary className="flex min-h-6 items-center gap-2 rounded-sm text-xs text-text-2">{run.children.length ? <Waypoints size={13} aria-hidden /> : <Wrench size={13} aria-hidden />}<span className="flex-1">{summary || 'Proceso'}</span><ChevronRight size={13} aria-hidden className="transition-transform group-open/run:rotate-90" /></summary>
          <div className="pt-1 pb-1"><Steps run={run} /></div>
        </details>
      )}
      {pending.map((a) => <ApprovalCard key={a.id} a={a} onDone={onChange} />)}
      {run.output && <Markdown text={run.output} />}
      {active && !run.output && !pending.length && run.steps.every((s) => s.status !== 'running') && <p className="flex items-center gap-2 text-sm text-text-2"><LoaderCircle size={14} aria-hidden className="animate-spin" />Pensando</p>}
      {run.error && <ErrorNote action={onRetry && <Button size="sm" busy={busy} icon={<RotateCcw size={13} aria-hidden />} onClick={() => void act(async () => { const r = await api<{ runId: string }>(`/api/runs/${run.id}/retry`, 'POST'); onRetry(r.runId); })}>Reintentar</Button>}>{run.error}</ErrorNote>}
      {run.status === 'cancelled' && onRetry && <Button size="sm" busy={busy} icon={<RotateCcw size={13} aria-hidden />} onClick={() => void act(async () => { const r = await api<{ runId: string }>(`/api/runs/${run.id}/retry`, 'POST'); onRetry(r.runId); })}>Continuar</Button>}
      {(all ? blocks : blocks.slice(0, max)).map((b, i) => <BlockView key={i} block={b} currency={currency} />)}
      {blocks.length > max && <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? 'Ver menos resultados' : `Ver ${plural(blocks.length - max, 'resultado más', 'resultados más')}`}</Button>}
      {!active && run.trigger !== 'direct' && (
        <footer className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-3">
          {consulted.length > 0 && <span>Fuentes: {consulted.slice(0, 5).map((b, i) => <span key={i}>{i > 0 && ', '}<Link href={b.href!} className="underline decoration-line-strong underline-offset-2 hover:text-text">{b.title}</Link></span>)}</span>}
          {run.model && <span className="font-mono text-2xs">{run.model}</span>}
          {!standalone && <Link href={`/ejecuciones/${run.id}`} className="underline decoration-line-strong underline-offset-2 hover:text-text">Ver ejecución</Link>}
        </footer>
      )}
    </article>
  );
}
