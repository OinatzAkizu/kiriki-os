'use client';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ENTITIES, type EntityKey } from '@/domain/entities';
import { api, ApiError } from '../api';
import { takeDraft } from '../draft';
import { ConfirmDialog } from '../ui/dialog';
import { useToast } from '../ui/toast';
import { RecordSheet } from './form';
import { QuickSheet, type QuickKind, type QuickState } from './quick';

export type RefOptions = Partial<Record<EntityKey, { id: string; label: string; parent?: string; kind?: string }[]>>;
export interface AppData { today: string; currency: string; tz: string; refs: RefOptions }
type Values = Record<string, unknown>;
interface Open { entity: EntityKey; id?: string; values: Values; /** Lo que ya se había escrito encima */ draft?: Values }

interface Api extends AppData {
  edit: (entity: EntityKey, id: string, values: Values) => void;
  create: (entity: EntityKey, defaults?: Values) => void;
  /** Registro en pocos toques. En el móvil, `create` también lo usa para movimientos y operaciones. */
  quick: (kind: QuickKind) => void;
  remove: (entity: EntityKey, id: string, title: string) => void;
  patch: (entity: EntityKey, id: string, values: Values, done: string) => Promise<void>;
}
const Ctx = createContext<Api | null>(null);
export const useRecords = (): Api => useContext(Ctx)!;

/** Un único editor para todas las entidades, disponible desde cualquier pantalla. */
export function RecordsProvider({ data, children }: { data: AppData; children: ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState<Open | null>(null);
  const [fast, setFast] = useState<QuickState | null>(null);
  const [doomed, setDoomed] = useState<{ entity: EntityKey; id: string; title: string } | null>(null);

  // Tras una recarga se vuelve a abrir lo que se estaba escribiendo.
  useEffect(() => {
    const record = takeDraft<Open>('registro');
    const quick = takeDraft<QuickState>('rapido');
    // eslint-disable-next-line react-hooks/set-state-in-effect -- solo existe en el navegador: no puede salir del servidor
    if (record) setOpen(record); else if (quick) setFast(quick); else return;
    toast('Hemos recuperado lo que estabas escribiendo.');
  }, [toast]);

  const patch = useCallback(async (entity: EntityKey, id: string, values: Values, done: string) => {
    try {
      await api(`/api/records/${entity}/${id}`, 'PATCH', values);
      toast(done);
      router.refresh();
    } catch (e) {
      const extra = e instanceof ApiError ? Object.values(e.fields)[0] : undefined;
      toast(extra ?? (e as Error).message, true);
    }
  }, [router, toast]);

  const value = useMemo<Api>(() => ({
    ...data, patch,
    edit: (entity, id, values) => setOpen({ entity, id, values }),
    create: (entity, defaults) => {
      const short = !defaults && (entity === 'transactions' || entity === 'trades') && window.matchMedia('(max-width: 767px)').matches;
      if (short) setFast({ kind: entity === 'trades' ? 'trade' : 'expense', v: {}, on: {} }); else setOpen({ entity, values: defaults ?? {} });
    },
    quick: (kind) => setFast({ kind, v: {}, on: {} }),
    remove: (entity, id, title) => setDoomed({ entity, id, title }),
  }), [data, patch]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {open && <RecordSheet key={`${open.entity}${open.id}`} {...open} onClose={() => setOpen(null)} onDelete={(title) => setDoomed({ entity: open.entity, id: open.id!, title })} />}
      {fast && <QuickSheet key={fast.kind} start={fast} onClose={() => setFast(null)} onFull={(entity, values) => { setFast(null); setOpen({ entity, values }); }} />}
      <ConfirmDialog open={!!doomed} title={`Eliminar ${doomed ? ENTITIES[doomed.entity].one : ''}`} confirm="Eliminar" onClose={() => setDoomed(null)}
        onConfirm={async () => {
          try {
            await api(`/api/records/${doomed!.entity}/${doomed!.id}`, 'DELETE');
            toast('Eliminado.');
            setOpen(null);
            router.refresh();
          } catch (e) {
            toast((e as Error).message, true);
          }
          setDoomed(null);
        }}>
        Se eliminará «{doomed?.title}» y lo que dependa de este registro. No se puede deshacer.
      </ConfirmDialog>
    </Ctx.Provider>
  );
}
