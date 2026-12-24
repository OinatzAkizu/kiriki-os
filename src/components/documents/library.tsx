'use client';
import clsx from 'clsx';
import { Download, FileText, LoaderCircle, Trash2, Upload } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { fold, number } from '@/domain/format';
import { api, useAction } from '../api';
import { Button, IconButton } from '../ui/button';
import { ConfirmDialog, Sheet } from '../ui/dialog';
import { Empty, ErrorNote, Sheetlike, Skeleton, Status } from '../ui/display';
import { useToast } from '../ui/toast';

interface Doc { id: string; name: string; mime: string; size: number; status: string; error: string | null; length: number; when: string }
const size = (n: number) => (n > 1e6 ? `${number(n / 1e6, 1)} MB` : `${number(Math.max(1, n / 1000), 0)} kB`);

export function DocumentLibrary({ docs, accept }: { docs: Doc[]; accept: string }) {
  const { run } = useAction();
  const toast = useToast();
  const params = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(params.get('abrir'));
  const [doomed, setDoomed] = useState<Doc | null>(null);
  const shown = docs.filter((d) => fold(d.name).includes(fold(q)));
  const upload = async (files: FileList | null) => {
    for (const f of [...(files ?? [])]) {
      setSending(f.name);
      const form = new FormData();
      form.append('file', f);
      const d = await run(() => api<{ name: string; status: string; error: string | null }>('/api/documents', 'POST', form));
      if (d) toast(d.status === 'ready' ? `${d.name} está listo.` : `${d.name}: ${d.error}`, d.status !== 'ready');
    }
    setSending(null);
    if (input.current) input.current.value = '';
  };
  const current = docs.find((d) => d.id === open);
  return (
    <>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void upload(e.dataTransfer.files); }} className={clsx('flex flex-wrap items-center gap-3 rounded-lg border border-dashed px-4 py-4', over ? 'border-mark bg-raised' : 'border-line-strong')}>
        <input ref={input} type="file" multiple hidden accept={accept} onChange={(e) => void upload(e.target.files)} />
        <Button variant="primary" busy={!!sending} icon={<Upload size={14} aria-hidden />} onClick={() => input.current?.click()}>Subir documentos</Button>
        <p className="min-w-0 flex-1 basis-56 text-sm text-text-2">{sending ? `Leyendo ${sending}` : 'O arrástralos aquí. PDF con texto, TXT, MD, CSV o JSON, hasta 15 MB.'}</p>
      </div>
      <Sheetlike>
        {docs.length > 5 && <div className="border-b border-line px-4 py-2.5"><input type="search" className="input sm:max-w-60" aria-label="Filtrar documentos" placeholder="Filtrar" value={q} onChange={(e) => setQ(e.target.value)} /></div>}
        {!docs.length ? <Empty title="Sin documentos">Con el reglamento de tu deporte subido, el agente arbitral podrá responder dudas citando el artículo.</Empty> : <ul className="divide-y divide-line">{shown.map((d) => (
          <li key={d.id} className="relative flex items-center gap-3 px-4 py-2.5 hover:bg-raised/60">
            <FileText size={16} aria-hidden className="shrink-0 text-text-3" />
            <div className="min-w-0 flex-1"><button type="button" onClick={() => setOpen(d.id)} className="block max-w-full truncate text-left text-sm font-[510] after:absolute after:inset-0">{d.name}</button><p className="text-xs text-text-3">{size(d.size)}, subido {d.when}</p></div>
            <span className="hidden sm:block"><Status tone={d.status === 'ready' ? 'pos' : 'neg'}>{d.status === 'ready' ? `${number(d.length, 0)} caracteres` : 'Sin texto legible'}</Status></span>
            <a href={`/api/documents/${d.id}/file`} aria-label={`Descargar ${d.name}`} className="relative z-10 grid size-7 place-items-center rounded-sm text-text-2 hover:bg-raised hover:text-text pointer-coarse:size-10"><Download size={15} aria-hidden /></a>
            <span className="relative z-10"><IconButton label={`Eliminar ${d.name}`} side="left" onClick={() => setDoomed(d)}><Trash2 size={15} aria-hidden /></IconButton></span>
          </li>
        ))}{!shown.length && <li className="px-4 py-6 text-center text-sm text-text-2">Ningún documento coincide.</li>}</ul>}
      </Sheetlike>
      <Sheet open={!!current} onClose={() => setOpen(null)} title={current?.name ?? ''} footer={current && <a href={`/api/documents/${current.id}/file`} className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-line-strong/60 px-3 text-sm hover:bg-raised"><Download size={14} aria-hidden />Descargar original</a>}>{current && <Preview key={current.id} doc={current} />}</Sheet>
      <ConfirmDialog open={!!doomed} title="Eliminar documento" confirm="Eliminar" onClose={() => setDoomed(null)} onConfirm={async () => { const d = doomed!; await run(() => api(`/api/documents/${d.id}`, 'DELETE'), 'Documento eliminado.'); setDoomed(null); }}>Se eliminan «{doomed?.name}» y el texto extraído. Los agentes dejarán de poder consultarlo.</ConfirmDialog>
    </>
  );
}

function Preview({ doc }: { doc: Doc }) {
  const [text, setText] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { let live = true; api<{ text: string[] }>(`/api/documents/${doc.id}`).then((r) => { if (live) setText(r.text); }).catch((e: Error) => { if (live) setError(e.message); }); return () => { live = false; }; }, [doc.id]);
  if (error || doc.error) return <ErrorNote>{error || doc.error}</ErrorNote>;
  if (!text) return <div className="space-y-2"><p className="flex items-center gap-2 text-sm text-text-2"><LoaderCircle size={14} className="animate-spin" aria-hidden />Cargando texto</p><Skeleton className="h-4" /><Skeleton className="h-4" /><Skeleton className="h-4 w-2/3" /></div>;
  return <><p className="mb-3 text-xs text-text-3">Texto extraído, tal como lo leen los agentes.</p><div className="space-y-3 text-sm break-words whitespace-pre-line">{text.map((x, i) => <p key={i}>{x}</p>)}</div>{text.length === 40 && <p className="mt-3 text-xs text-text-3">Vista previa del principio. Descarga el original para verlo entero.</p>}</>;
}
