'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import { useToast } from './ui/toast';

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly fields: Record<string, string> = {}) { super(message); }
}

/** Identificador de envío. `crypto.randomUUID` no existe fuera de HTTPS o localhost; esto sí. */
export const newId = () => { const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6]! & 15) | 64; b[8] = (b[8]! & 63) | 128; return [...b].map((x, i) => (i === 4 || i === 6 || i === 8 || i === 10 ? '-' : '') + x.toString(16).padStart(2, '0')).join(''); };

/** El mismo contenido conserva su identificador al repetirlo tras un corte: el servidor no lo guarda dos veces. */
export function useAttempt() {
  const last = useRef<{ body: string; id: string } | null>(null);
  return useCallback((body: unknown) => {
    const key = JSON.stringify(body);
    if (last.current?.body !== key) last.current = { body: key, id: newId() };
    return last.current.id;
  }, []);
}

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown, attempt?: string): Promise<T> {
  const form = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(path, { method, headers: { ...(body && !form ? { 'content-type': 'application/json' } : {}), ...(attempt ? { 'idempotency-key': attempt } : {}) }, body: form ? body : body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError('No hay conexión con KIRIKI. No se ha perdido nada de lo escrito: vuelve a intentarlo cuando se recupere.', 0);
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string; fields?: Record<string, string> }) | null;
  if (res.status === 401 && !path.startsWith('/api/auth')) window.location.assign('/entrar');
  if (!res.ok) throw new ApiError(data?.error ?? 'Algo ha fallado. Vuelve a intentarlo.', res.status, data?.fields);
  return data as T;
}

/** Acción con estado de espera, aviso de resultado y refresco de los datos de la página. */
export function useAction() {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>, done?: string): Promise<T | undefined> => {
    setBusy(true);
    try {
      const r = await fn();
      if (done) toast(done);
      router.refresh();
      return r;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Algo ha fallado.', true);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, [router, toast]);
  return { run, busy };
}
