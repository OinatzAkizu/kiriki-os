'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { useToast } from './ui/toast';

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly fields: Record<string, string> = {}) { super(message); }
}

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(path, { method, headers: body && !form ? { 'content-type': 'application/json' } : undefined, body: form ? body : body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError('No hay conexión con KIRIKI OS. Comprueba la red y vuelve a intentarlo.', 0);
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
