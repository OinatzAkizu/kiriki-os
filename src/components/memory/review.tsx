'use client';
import Link from 'next/link';
import { api, useAction } from '../api';
import { EditButton } from '../records/buttons';
import { Button } from '../ui/button';

interface Item { id: string; content: string; evidence: string | null; category?: string; runId: string | null; record: Record<string, unknown> }

export function MemoryReview({ items }: { items: Item[] }) {
  const { run, busy } = useAction();
  return (
    <ul className="divide-y divide-line">{items.map((m) => (
      <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
        <div className="min-w-0 flex-1 basis-72"><p className="text-sm">{m.content}</p>{m.evidence && <p className="text-xs text-text-2">Dijiste: «{m.evidence}». {m.runId && <Link href={`/ejecuciones/${m.runId}`} className="underline underline-offset-2">Ver contexto</Link>}</p>}</div>
        <div className="flex gap-2"><Button size="sm" variant="primary" disabled={busy} onClick={() => void run(() => api(`/api/memories/${m.id}/confirm`, 'POST'), 'Recuerdo confirmado.')}>Confirmar</Button><EditButton entity="memories" id={m.id} values={m.record}>Corregir</EditButton><Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => api(`/api/records/memories/${m.id}`, 'DELETE'), 'Recuerdo descartado.')}>Descartar</Button></div>
      </li>
    ))}</ul>
  );
}
