'use client';
import { useEffect, useRef } from 'react';

const PREFIX = 'kiriki:borrador:';
/**
 * Lo escrito y no guardado sobrevive a una recarga (actualización, o el móvil liberando memoria). Se queda en la memoria de esta pestaña:
 * desaparece al cerrarla, al guardar, al descartar y al cerrar sesión, y nunca pasa por la caché del trabajador de servicio.
 */
export function useDraft<T>(key: string, value: T | null): void {
  const latest = useRef(value);
  useEffect(() => { latest.current = value; });
  useEffect(() => {
    const save = () => { try { if (latest.current === null) sessionStorage.removeItem(PREFIX + key); else sessionStorage.setItem(PREFIX + key, JSON.stringify(latest.current)); } catch { /* sin espacio o sin permiso: no hay borrador */ } };
    const hidden = () => { if (document.visibilityState === 'hidden') save(); };
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', hidden);
    return () => { window.removeEventListener('pagehide', save); document.removeEventListener('visibilitychange', hidden); try { sessionStorage.removeItem(PREFIX + key); } catch { /* sin permiso */ } };
  }, [key]);
}
/** Lee un borrador y lo retira. */
export function takeDraft<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    sessionStorage.removeItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch { return null; }
}
export const clearDrafts = (): void => { try { for (const k of Object.keys(sessionStorage)) if (k.startsWith(PREFIX)) sessionStorage.removeItem(k); } catch { /* sin permiso */ } };
