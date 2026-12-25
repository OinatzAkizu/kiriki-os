'use client';
import clsx from 'clsx';
import { ArrowUp, Paperclip, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AgentKey } from '@/domain/modules';
import { mergeLatest } from '@/domain/thread';
import type { MessageView, Thread } from '@/server/services/conversations';
import type { RunView } from '@/server/services/runs';
import { api, newId } from '../api';
import { takeDraft, useDraft } from '../draft';
import { CHANGED } from '../shell/connection';
import { useShell } from '../shell/context';
import { Button, IconButton } from '../ui/button';
import { useToast } from '../ui/toast';
import { RunCard } from './run';
import { isActive } from './run-status';

/** Sigue una ejecución hasta que termina. */
function useRunStream(id: string | null, onRun: (r: RunView) => void) {
  useEffect(() => {
    if (!id) return;
    const es = new EventSource(`/api/runs/${id}/stream`);
    es.onmessage = (e: MessageEvent<string>) => {
      const r = JSON.parse(e.data) as RunView;
      onRun(r);
      if (!isActive(r.status)) es.close();
    };
    return () => es.close();
  }, [id, onRun]);
}

const IDEAS: Partial<Record<AgentKey, string[]>> = {
  kiriki: ['Prepárame la semana con partidos, tareas y objetivos', '¿Qué debería atender hoy y por qué?', 'Compara mis resultados del mes con mis objetivos'],
  finance: ['¿En qué he gastado más este mes que el anterior?', '¿Cuánto tendré en seis meses si ahorro un 10 % más?'],
  trading: ['¿Cuánto me cuestan las operaciones fuera del plan?', 'Compara esta semana con la anterior'],
  refereeing: ['¿Qué errores se repiten en mis últimos partidos?', '¿Qué partidos tengo sin cobrar?'],
  software: ['¿Qué falta para cerrar la próxima versión?', 'Divide la siguiente versión en tareas'],
  business: ['¿Qué oportunidad debería mover primero?', 'Calcula un presupuesto de 20 horas a 35 € con un 15 % de margen'],
  productivity: ['Planifica mañana con lo que tengo pendiente', '¿Hay algún solapamiento esta semana?'],
};

export function Chat({ conversation, initial = [], more: startMore = false, agent: startAgent, draft = '', compact, onConversation }: { conversation?: string; initial?: MessageView[]; more?: boolean; agent: AgentKey; draft?: string; compact?: boolean; onConversation?: (id: string) => void }) {
  const router = useRouter();
  const toast = useToast();
  const { agents, aiReady } = useShell();
  const [id, setId] = useState<string | null>(conversation ?? null);
  const [{ messages, more }, setThread] = useState<{ messages: MessageView[]; more: boolean }>({ messages: initial, more: startMore });
  const [older, setOlder] = useState(false);
  const [agent, setAgent] = useState<AgentKey>(startAgent);
  const [touched, setTouched] = useState(false);
  const [text, setText] = useState(draft);
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const follow = useRef(true);
  /** Altura antes de añadir mensajes por arriba, para que la lectura no salte. */
  const held = useRef<number | null>(null);
  const asked = useRef(0);
  /** El mismo envío conserva su identificador si se repite tras un fallo de red: el servidor no lo duplica. */
  const attempt = useRef<{ body: string; id: string } | null>(null);

  // En el panel lateral el agente propuesto es el de la pantalla, hasta que se elige otro o se empieza a hablar.
  const chosen = compact && !touched && !messages.length ? startAgent : agent;
  const current = agents.find((a) => a.key === chosen)!;
  const live = messages.map((m) => m.run).find((r) => r && isActive(r.status)) ?? null;

  const onRun = useCallback((r: RunView) => {
    setThread((s) => ({ ...s, messages: s.messages.map((m) => (m.run?.id === r.id ? { ...m, run: r } : m)) }));
    if (!isActive(r.status)) router.refresh();
  }, [router]);
  useRunStream(live?.id ?? null, onRun);
  // Al llegar con un texto preparado basta con pulsar Intro.
  useEffect(() => { const el = area.current; if (el && !compact && (draft || matchMedia('(pointer: fine)').matches)) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, [compact, draft]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (held.current !== null) { el.scrollTop += el.scrollHeight - held.current; held.current = null; }
    else if (messages.length && follow.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const reload = useCallback(async (cid: string) => {
    const turn = (asked.current += 1);
    const page = await api<Thread>(`/api/conversations/${cid}`);
    // Si ha salido otra recarga después, esta respuesta ya es antigua.
    if (turn === asked.current) setThread((s) => mergeLatest(s, { messages: page.messages, more: page.more }));
  }, []);
  // Lo que se escribe en otro dispositivo aparece aquí sin recargar.
  useEffect(() => {
    if (!id) return;
    const on = () => { if (!busy) void reload(id).catch(() => {}); };
    window.addEventListener(CHANGED, on);
    return () => window.removeEventListener(CHANGED, on);
  }, [id, busy, reload]);
  const place = compact ? 'panel' : `chat:${id ?? 'nueva'}`;
  // eslint-disable-next-line react-hooks/set-state-in-effect -- el borrador solo existe en el navegador
  useEffect(() => { const d = takeDraft<string>(place); if (d) setText(d); }, [place]);
  useDraft(place, text.trim() && text !== draft ? text : null);
  const loadOlder = async () => {
    const top = messages[0];
    if (!id || !top || older) return;
    setOlder(true);
    try {
      const page = await api<Thread>(`/api/conversations/${id}?before=${top.id}`);
      held.current = box.current?.scrollHeight ?? null;
      setThread((s) => (s.messages[0]?.id === top.id ? { messages: [...page.messages, ...s.messages], more: page.more } : s));
    } catch (e) { toast((e as Error).message, true); }
    setOlder(false);
  };
  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    follow.current = true;
    const full = { ...body, agentKey: chosen, ...(id ? { conversationId: id } : {}) };
    const key = JSON.stringify(full);
    if (attempt.current?.body !== key) attempt.current = { body: key, id: newId() };
    try {
      const r = await api<{ conversationId: string }>('/api/chat', 'POST', { ...full, requestId: attempt.current.id });
      attempt.current = null;
      setAgent(chosen);
      await reload(r.conversationId);
      if (!id) {
        setId(r.conversationId);
        onConversation?.(r.conversationId);
        if (!compact) window.history.replaceState(null, '', `/asistente/${r.conversationId}`);
        router.refresh();
      }
      return true;
    } catch (e) {
      toast((e as Error).message, true);
      return false;
    } finally {
      setBusy(false);
      area.current?.focus();
    }
  };
  const send = async () => {
    if (!text.trim() || busy || live || !aiReady) return;
    if (await post({ text, ...(files.length ? { attachments: files.map((f) => f.id) } : {}) })) { setText(''); setFiles([]); }
  };
  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploading(true);
    for (const f of [...list].slice(0, 10)) {
      const form = new FormData();
      form.append('file', f);
      try {
        const d = await api<{ id: string; name: string; status: string; error: string | null }>('/api/documents', 'POST', form);
        if (d.status === 'ready') setFiles((x) => [...x, d]);
        else toast(`${d.name}: ${d.error ?? 'no se ha podido leer.'}`, true);
      } catch (e) { toast(`${f.name}: ${(e as Error).message}`, true); }
    }
    setUploading(false);
    if (picker.current) picker.current.value = '';
  };

  const pad = compact ? 'px-3' : 'mx-auto w-full max-w-[820px] px-4 md:px-6';
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={box} onScroll={(e) => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }} className="min-h-0 flex-1 overflow-y-auto">
        <div className={clsx(pad, 'space-y-6 py-5')}>
          {!messages.length && (
            <div className={compact ? '' : 'pt-[8vh]'}>
              <h2 className={compact ? 'text-base' : 'text-xl'}>{aiReady ? (compact ? `Pregunta a ${current.name}` : '¿Qué necesitas resolver?') : 'Falta conectar un modelo de IA'}</h2>
              <p className="mt-1 max-w-[60ch] text-sm text-text-2">{aiReady ? `${current.role}. Consulta tus datos reales y te pide permiso antes de cambiar algo importante.` : 'Para conversar, KIRIKI necesita un proveedor: un servicio comercial con tu clave o un modelo en tu propio equipo. Mientras tanto puedes consultar tus datos directamente.'}</p>
              {!aiReady && <Link href="/configuracion?vista=ia" className="mt-3 inline-flex h-8 items-center rounded-sm bg-action px-3 text-sm font-[510] text-on-action">Conectar un proveedor</Link>}
              {aiReady && <ul className="mt-4 divide-y divide-line border-y border-line">{(IDEAS[chosen] ?? []).map((x) => <li key={x}><button type="button" onClick={() => { setText(x); area.current?.focus(); }} className="block w-full py-2 text-left text-sm text-text-2 hover:text-text">{x}</button></li>)}</ul>}
              <h3 className="mt-5 text-sm">Consultas directas, sin IA</h3>
              <div className="mt-2 flex flex-wrap gap-1.5 max-md:-mx-4 max-md:flex-nowrap max-md:overflow-x-auto max-md:px-4 max-md:pb-1 max-md:[scrollbar-width:none]">{current.queries.slice(0, compact ? 6 : 14).map((x) => <Button key={x.tool} size="sm" disabled={busy} onClick={() => void post({ tool: x.tool, input: {} })}>{x.label}</Button>)}</div>
            </div>
          )}
          {more && <div className="flex justify-center"><Button size="sm" variant="ghost" busy={older} onClick={() => void loadOlder()}>Ver mensajes anteriores</Button></div>}
          {messages.map((m) => (
            <div key={m.id} data-message className="space-y-4">
              <div className="ml-auto w-fit max-w-[85%] rounded-lg bg-raised px-3 py-2 text-base break-words whitespace-pre-wrap">{m.content}{m.attachments.length > 0 && <p className="mt-1 text-xs text-text-2">Adjuntos: {m.attachments.map((a) => a.name).join(', ')}</p>}</div>
              {m.run ? <RunCard run={m.run} compact={compact} onChange={() => { if (id) void reload(id); }} onRetry={m.id === messages.at(-1)?.id ? () => { if (id) void reload(id); } : undefined} /> : <p className="text-sm text-text-3">Sin respuesta.</p>}
            </div>
          ))}
        </div>
      </div>
      <div className={clsx(pad, 'shrink-0 pb-3')}>
        <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="rounded-lg border border-line-strong bg-panel focus-within:border-info">
          {files.length > 0 && <ul className="flex flex-wrap gap-1.5 px-3 pt-2.5">{files.map((f) => <li key={f.id} className="inline-flex h-7 max-w-full items-center gap-1 rounded-sm bg-raised pr-1 pl-2 text-xs"><span className="truncate">{f.name}</span><button type="button" aria-label={`Quitar ${f.name}`} onClick={() => setFiles(files.filter((x) => x.id !== f.id))} className="grid size-5 place-items-center text-text-2 hover:text-text"><X size={12} aria-hidden /></button></li>)}</ul>}
          <textarea ref={area} value={text} onChange={(e) => setText(e.target.value)} rows={compact ? 2 : 3} aria-label="Mensaje" disabled={!aiReady} placeholder={aiReady ? `Escribe a ${current.name}` : 'Conecta un proveedor de IA para escribir'}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); void send(); } }} className="block max-h-60 w-full resize-none bg-transparent px-3 pt-2.5 text-base outline-none pointer-coarse:field-sizing-content pointer-coarse:max-h-40 pointer-coarse:min-h-11 pointer-coarse:text-lg disabled:cursor-not-allowed" />
          <div className="flex items-center gap-1 p-1.5">
            <input ref={picker} type="file" multiple hidden accept=".txt,.md,.csv,.json,.pdf" onChange={(e) => void upload(e.target.files)} />
            <IconButton label="Adjuntar documentos" side="top" disabled={!aiReady || uploading} onClick={() => picker.current?.click()}><Paperclip size={15} aria-hidden /></IconButton>
            <select aria-label="Agente" value={chosen} onChange={(e) => { setTouched(true); setAgent(e.target.value as AgentKey); }} disabled={!!live} className="h-7 max-w-44 rounded-sm bg-transparent px-1.5 text-xs text-text-2 hover:bg-raised pointer-coarse:h-10">
              {agents.map((a) => <option key={a.key} value={a.key} disabled={!a.enabled} className="bg-panel text-text">{a.key === 'kiriki' ? 'KIRIKI, coordina a todos' : a.name}{a.enabled ? '' : ' (desactivado)'}</option>)}
            </select>
            {uploading && <span className="text-xs text-text-2">Leyendo documento</span>}
            <button type="submit" aria-label="Enviar" disabled={!text.trim() || busy || !!live || !aiReady || uploading} className="ml-auto grid size-7 place-items-center rounded-sm bg-action text-on-action disabled:opacity-35 pointer-coarse:size-10"><ArrowUp size={16} aria-hidden /></button>
          </div>
        </form>
        {!compact && aiReady && <p className="mt-1.5 text-center text-xs text-text-3"><span className="pointer-coarse:hidden">Intro envía, Mayús+Intro añade una línea. </span>El texto lo escribe un modelo y puede equivocarse; las tablas y cifras salen de tus datos.</p>}
      </div>
    </div>
  );
}
