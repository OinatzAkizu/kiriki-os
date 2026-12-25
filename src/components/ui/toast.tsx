'use client';
import { Check, CircleAlert, X } from 'lucide-react';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

interface Toast { id: number; text: string; error?: boolean }
const Ctx = createContext<(text: string, error?: boolean) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const next = useRef(0);
  const drop = (id: number) => setItems((x) => x.filter((i) => i.id !== id));
  const show = useCallback((text: string, error?: boolean) => {
    const id = (next.current += 1);
    setItems((x) => [...x.slice(-2), { id, text, error }]);
    setTimeout(() => drop(id), error ? 8000 : 4000);
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 max-md:bottom-[calc(68px+env(safe-area-inset-bottom))] flex w-[min(360px,calc(100vw-32px))] flex-col gap-2">
        {items.map((i) => (
          <div key={i.id} role={i.error ? 'alert' : 'status'} className="pointer-events-auto flex items-start gap-2 rounded-md bg-raised py-2 pr-1 pl-3 text-sm shadow-lift">
            {i.error ? <CircleAlert size={16} className="mt-1 shrink-0 text-neg" aria-hidden /> : <Check size={16} className="mt-1 shrink-0 text-pos" aria-hidden />}
            <span className="min-w-0 flex-1 py-0.5">{i.text}</span>
            <button type="button" aria-label="Cerrar aviso" onClick={() => drop(i.id)} className="grid size-6 place-items-center rounded-sm text-text-3 hover:text-text"><X size={14} aria-hidden /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
