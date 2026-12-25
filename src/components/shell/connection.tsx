'use client';
import { CloudOff, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '../ui/button';
import { useToast } from '../ui/toast';

const EVERY = 4000;
/** Algo ha cambiado, aquí o en otro dispositivo. Lo escuchan las pantallas que guardan su propio estado, como el chat. */
export const CHANGED = 'kiriki:cambios';

// ───────────── Instalación ─────────────

interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
if (typeof window !== 'undefined') {
  // El navegador lo ofrece una sola vez y muy pronto: se guarda hasta que la persona lo pida.
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e as InstallEvent; tell(); });
  window.addEventListener('appinstalled', () => { offer = null; tell(); });
}
const subscribe = (cb: () => void) => { listeners.add(cb); const m = matchMedia('(display-mode: standalone)'); m.addEventListener('change', cb); return () => { listeners.delete(cb); m.removeEventListener('change', cb); }; };
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
export function useInstall() {
  const ready = useSyncExternalStore(subscribe, () => offer !== null, () => false);
  const done = useSyncExternalStore(subscribe, installed, () => false);
  const install = async () => { const e = offer; if (!e) return false; offer = null; await e.prompt(); const r = await e.userChoice; tell(); return r.outcome === 'accepted'; };
  return { ready, installed: done, install };
}

// ───────────── Conexión, sincronización y versión ─────────────

const registration = async () => ('serviceWorker' in navigator && window.isSecureContext ? (await navigator.serviceWorker.getRegistration('/')) ?? null : null);

/**
 * Pregunta cada pocos segundos si algo ha cambiado. La misma pregunta sirve para tres cosas:
 * saber si hay conexión, traer lo que se ha hecho en otro dispositivo y descubrir una versión nueva.
 */
export function Connection({ build, mark }: { build: string; mark: string }) {
  const router = useRouter();
  const toast = useToast();
  const [offline, setOffline] = useState(false);
  const [update, setUpdate] = useState(false);
  const [updating, setUpdating] = useState(false);
  const seen = useRef(mark);
  const fails = useRef(0);
  const lost = useRef(false);
  // Lo que ya está pintado: tras guardar algo aquí no hace falta volver a pedirlo.
  useEffect(() => { seen.current = mark; }, [mark]);

  const ask = useCallback(async () => {
    try {
      const res = await fetch('/api/pulse', { signal: AbortSignal.timeout(8000), cache: 'no-store' });
      if (res.status === 401) { window.location.assign('/entrar'); return; }
      if (!res.ok) throw new Error(String(res.status));
      const p = (await res.json()) as { build: string; mark: string };
      fails.current = 0;
      if (lost.current) { lost.current = false; setOffline(false); toast('Conexión recuperada.'); }
      // Con una versión nueva, refrescar obligaría a recargar la página: eso lo decide la persona.
      if (p.build !== build) { setUpdate(true); return; }
      if (p.mark !== seen.current) { seen.current = p.mark; router.refresh(); window.dispatchEvent(new Event(CHANGED)); }
    } catch {
      fails.current += 1;
      // Un fallo suelto puede ser un cambio de antena; dos seguidos ya no.
      if (fails.current >= 2 || !navigator.onLine) { lost.current = true; setOffline(true); }
    }
  }, [build, router, toast]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stop = false;
    let running = false;
    const loop = async () => {
      clearTimeout(timer);
      if (stop || running) return;
      if (document.visibilityState === 'visible') { running = true; await ask(); running = false; }
      if (!stop) timer = setTimeout(() => void loop(), fails.current === 1 ? 1000 : EVERY);
    };
    const now = () => void loop();
    timer = setTimeout(now, EVERY);
    window.addEventListener('online', now);
    window.addEventListener('offline', now);
    document.addEventListener('visibilitychange', now);
    return () => { stop = true; clearTimeout(timer); window.removeEventListener('online', now); window.removeEventListener('offline', now); document.removeEventListener('visibilitychange', now); };
  }, [ask]);

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    // Esta página ya es de la versión en marcha: un trabajador nuevo que esté esperando puede entrar sin molestar.
    const settle = (r: ServiceWorkerRegistration) => {
      r.waiting?.postMessage('actualizar');
      const next = r.installing;
      if (next && navigator.serviceWorker.controller) next.addEventListener('statechange', () => { if (next.state === 'installed') next.postMessage('actualizar'); });
    };
    void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then((r) => { settle(r); r.addEventListener('updatefound', () => { if (!document.documentElement.dataset.antigua) settle(r); }); }).catch(() => {});
    const open = (e: MessageEvent<{ type?: string; url?: string }>) => { if (e.data?.type === 'abrir' && e.data.url) router.push(e.data.url); };
    navigator.serviceWorker.addEventListener('message', open);
    return () => navigator.serviceWorker.removeEventListener('message', open);
  }, [router]);
  useEffect(() => { if (update) document.documentElement.dataset.antigua = '1'; }, [update]);

  const apply = async () => {
    setUpdating(true);
    try {
      const r = await registration();
      if (r) {
        await r.update().catch(() => {});
        const next = r.waiting ?? r.installing;
        if (next) {
          const changed = new Promise<void>((ok) => { navigator.serviceWorker.addEventListener('controllerchange', () => ok(), { once: true }); setTimeout(ok, 3000); });
          if (next.state === 'installed') next.postMessage('actualizar'); else next.addEventListener('statechange', () => { if (next.state === 'installed') next.postMessage('actualizar'); });
          await changed;
        }
      }
    } finally { window.location.reload(); }
  };

  if (offline) return (
    <div role="status" className="flex shrink-0 items-center gap-2.5 border-b border-warn/40 bg-warn/8 px-4 py-2 text-xs md:px-6">
      <CloudOff size={15} aria-hidden className="shrink-0 text-warn" />
      <span className="min-w-0 flex-1"><span className="font-[560]">Sin conexión con KIRIKI.</span> Lo que ves puede haber cambiado. Puedes seguir escribiendo y guardar cuando vuelva.</span>
      <button type="button" onClick={() => void ask()} className="hit shrink-0 rounded-sm font-[560] underline underline-offset-2">Reintentar</button>
    </div>
  );
  if (update) return (
    <div role="status" className="flex shrink-0 items-center gap-2.5 border-b border-line bg-raised px-4 py-1.5 text-xs md:px-6">
      <RefreshCw size={15} aria-hidden className="shrink-0 text-mark" />
      <span className="min-w-0 flex-1"><span className="font-[560]">Hay una versión nueva.</span> Lo que estés escribiendo se conserva.</span>
      <Button size="sm" variant="primary" busy={updating} onClick={() => void apply()}>Actualizar</Button>
    </div>
  );
  return null;
}
