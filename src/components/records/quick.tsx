'use client';
import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { CATEGORIES } from '@/domain/entities';
import { localInput } from '@/domain/time';
import type { QuickData } from '@/server/services/quick';
import { api, ApiError, useAttempt } from '../api';
import { useDraft } from '../draft';
import { Button } from '../ui/button';
import { ConfirmDialog, Sheet } from '../ui/dialog';
import { ErrorNote } from '../ui/display';
import { useToast } from '../ui/toast';
import { FieldShell, parseNumber } from './form';
import { useRecords } from './provider';

export type QuickKind = 'expense' | 'income' | 'trade';
export interface QuickState { kind: QuickKind; v: Record<string, string>; on: Record<string, boolean> }

function Segmented<K extends string>({ label, value, options, onChange }: { label: string; value: K; options: [K, string][]; onChange: (k: K) => void }) {
  return <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-md bg-raised p-1">{options.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)} className={clsx('h-9 rounded-sm text-sm', value === k ? 'bg-panel font-[560] shadow-[0_0_0_1px_var(--line-strong)]' : 'text-text-2')}>{l}</button>)}</div>;
}
/** Sugerencias de un toque. Al pulsar la elegida se deja en blanco para escribir otra. */
function Chips({ label, value, options, onPick }: { label: string; value: string; options: string[]; onPick: (v: string) => void }) {
  if (!options.length) return null;
  return <div role="group" aria-label={label} className="flex flex-wrap gap-2">{options.map((o) => { const on = o.toLowerCase() === value.trim().toLowerCase(); return <button key={o} type="button" aria-pressed={on} onClick={() => onPick(on ? '' : o)} className={clsx('h-9 max-w-full truncate rounded-full border px-3.5 text-sm', on ? 'border-transparent bg-action font-[560] text-on-action' : 'border-line-strong/60 text-text')}>{o}</button>; })}</div>;
}
function Amount({ id, label, value, onChange, error, currency, autoFocus }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; currency: string; autoFocus?: boolean }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs text-text-2">{label}</label>
      <div className={clsx('flex items-baseline gap-2 border-b pb-1 focus-within:border-info', error ? 'border-neg' : 'border-line-strong')}>
        <input id={id} name="amount" inputMode="decimal" enterKeyHint="next" autoComplete="off" autoFocus={autoFocus} placeholder="0,00" aria-invalid={!!error} aria-describedby={error ? `${id}-m` : undefined} value={value} onChange={(e) => onChange(e.target.value)} className="num w-full min-w-0 bg-transparent text-[34px] leading-[44px] font-[560] tracking-[-0.02em] outline-none" />
        <span aria-hidden className="text-lg text-text-3">{currency}</span>
      </div>
      {error && <p id={`${id}-m`} className="mt-1 text-xs text-neg">{error}</p>}
    </div>
  );
}

/** Registro en pocos toques para el móvil. Guarda en el mismo sitio y con las mismas reglas que el formulario completo. */
export function QuickSheet({ start, onClose, onFull }: { start: QuickState; onClose: () => void; onFull: (entity: 'transactions' | 'trades', values: Record<string, unknown>) => void }) {
  const { refs, currency, today, tz, create } = useRecords();
  const router = useRouter();
  const toast = useToast();
  const attempt = useAttempt();
  const uid = useId();
  const accounts = refs.accounts ?? [];
  const [s, setS] = useState<QuickState>(() => ({ kind: start.kind, v: { date: today, openedAt: localInput(new Date(), tz), ...start.v }, on: { followedPlan: true, open: false, lost: false, short: false, ...start.on } }));
  const [data, setData] = useState<QuickData | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(Object.keys(start.v).length > 0);
  const [leaving, setLeaving] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const { kind, v, on } = s;
  const trade = kind === 'trade';
  useDraft('rapido', dirty ? s : null);
  // Si no llega, el formulario funciona igual con las categorías de siempre.
  useEffect(() => { let live = true; api<QuickData>('/api/quick').then((d) => { if (live) setData(d); }).catch(() => {}); return () => { live = false; }; }, []);

  const set = (k: string, x: string) => { setDirty(true); setS((o) => ({ ...o, v: { ...o.v, [k]: x } })); if (errors[k]) setErrors(({ [k]: _, ...rest }) => rest); };
  const flag = (k: string, x: boolean) => { setDirty(true); setS((o) => ({ ...o, on: { ...o.on, [k]: x } })); };
  const known = (id: string | null | undefined) => (id && accounts.some((a) => a.id === id) ? id : '');
  const account = v.accountId ?? (trade ? known(data?.tradeAccountId) : known(data?.accountId) || accounts[0]?.id || '');
  const suggested = trade ? [] : [...new Set([...(data?.[kind] ?? []), ...(kind === 'income' ? ['Nómina', 'Otros'] : CATEGORIES.slice(0, 6))])].slice(0, 8);

  const values = (): Record<string, unknown> => {
    const n = (k: string) => { const x = parseNumber(v[k] ?? ''); return Number.isNaN(x) ? null : x; };
    if (!trade) return { kind, amount: n('amount'), category: v.category?.trim() || null, description: v.description?.trim() || null, date: v.date, accountId: account || null };
    const symbol = v.symbol?.trim().toUpperCase() || null;
    const amount = n('amount');
    return {
      symbol, instrument: data?.symbols.find((x) => x.symbol === symbol)?.instrument ?? (/^[A-Z]{6}$/.test(symbol ?? '') ? 'forex' : 'index'), direction: on.short ? 'short' : 'long',
      openedAt: v.openedAt, closedAt: on.open ? null : (v.closedAt ?? v.openedAt), pnl: on.open || amount === null ? null : on.lost ? -Math.abs(amount) : Math.abs(amount),
      riskAmount: n('riskAmount'), setup: v.setup?.trim() || null, followedPlan: on.followedPlan, accountId: account || null,
    };
  };
  const focus = (k: string) => (form.current?.elements.namedItem(k) as HTMLElement | null)?.focus?.();
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const out = values();
    const bad: Record<string, string> = {};
    if (trade ? !on.open && out.pnl === null : out.amount === null) bad.amount = trade ? 'Escribe el resultado o marca que sigue abierta.' : 'Escribe el importe.';
    if (v.riskAmount?.trim() && out.riskAmount === null) bad.riskAmount = 'Escribe un número.';
    if (trade && !out.symbol) bad.symbol = 'Elige o escribe el instrumento.';
    if (!trade && !out.category) bad.category = 'Elige o escribe una categoría.';
    if (!trade && !out.accountId) bad.accountId = 'Elige una cuenta.';
    if (Object.keys(bad).length) { setErrors(bad); focus(Object.keys(bad)[0]!); return; }
    setBusy(true);
    setFailure('');
    try {
      await api(`/api/records/${trade ? 'trades' : 'transactions'}`, 'POST', out, attempt(out));
      toast(trade ? 'Operación guardada.' : kind === 'income' ? 'Ingreso guardado.' : 'Gasto guardado.');
      onClose();
      router.refresh();
    } catch (x) {
      const f = x instanceof ApiError ? x.fields : {};
      const mapped: Record<string, string> = { ...f, ...(f.pnl ? { amount: f.pnl } : {}) };
      setErrors(mapped);
      const visible = ['amount', 'category', 'symbol', 'riskAmount', 'accountId', 'date', 'openedAt', 'closedAt', 'setup', 'description'].filter((k) => mapped[k]);
      setFailure(visible.length ? '' : Object.values(f)[0] ?? (x as Error).message);
      if (visible[0]) focus(visible[0]);
      setBusy(false);
    }
  };
  const full = () => { const out = values(); onFull(trade ? 'trades' : 'transactions', Object.fromEntries(Object.entries(out).filter(([, x]) => x !== null))); };

  return (
    <Sheet open onClose={() => (dirty ? setLeaving(true) : onClose())} title={trade ? 'Nueva operación' : 'Nuevo movimiento'} footer={accounts.length || trade ? <><Button type="submit" form={uid} variant="primary" busy={busy} className="!h-11 flex-1">{trade ? 'Guardar operación' : kind === 'income' ? 'Guardar ingreso' : 'Guardar gasto'}</Button><Button variant="ghost" className="!h-11" onClick={full}>Todos los campos</Button></> : undefined}>
      {!accounts.length && !trade ? (
        <div className="py-2"><p className="text-base">Antes necesitas una cuenta</p><p className="mt-1 mb-4 text-sm text-text-2">Cada movimiento sale de una cuenta o entra en ella: así se calcula tu patrimonio.</p><Button variant="primary" onClick={() => { onClose(); create('accounts'); }}>Nueva cuenta</Button></div>
      ) : (
        <form id={uid} ref={form} onSubmit={save} noValidate className="space-y-5">
          {failure && <ErrorNote>{failure}</ErrorNote>}
          {!trade ? <>
            <Segmented label="Tipo" value={kind} options={[['expense', 'Gasto'], ['income', 'Ingreso']]} onChange={(k) => { setErrors({}); setS((o) => ({ ...o, kind: k, v: { ...o.v, category: '' } })); }} />
            <Amount id={`${uid}-a`} label="Importe" value={v.amount ?? ''} onChange={(x) => set('amount', x)} error={errors.amount} currency={currency} autoFocus />
            <div className="space-y-2">
              <FieldShell id={`${uid}-c`} label="Categoría" required error={errors.category}><input id={`${uid}-c`} name="category" className="input" autoComplete="off" maxLength={60} value={v.category ?? ''} aria-invalid={!!errors.category} placeholder="Escribe otra o elige una" onChange={(e) => set('category', e.target.value)} /></FieldShell>
              <Chips label="Categorías frecuentes" value={v.category ?? ''} options={suggested} onPick={(x) => set('category', x)} />
            </div>
            <FieldShell id={`${uid}-d`} label="Concepto" error={errors.description}><input id={`${uid}-d`} name="description" className="input" autoComplete="off" value={v.description ?? ''} onChange={(e) => set('description', e.target.value)} /></FieldShell>
            <div className="grid grid-cols-2 gap-3">
              <FieldShell id={`${uid}-n`} label="Cuenta" required error={errors.accountId}><select id={`${uid}-n`} name="accountId" className="input" value={account} onChange={(e) => set('accountId', e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></FieldShell>
              <FieldShell id={`${uid}-f`} label="Fecha" required error={errors.date}><input id={`${uid}-f`} name="date" type="date" className="input" value={v.date} onChange={(e) => set('date', e.target.value)} /></FieldShell>
            </div>
          </> : <>
            <div className="space-y-2">
              <FieldShell id={`${uid}-s`} label="Instrumento" required error={errors.symbol}><input id={`${uid}-s`} name="symbol" className="input uppercase placeholder:normal-case" autoCapitalize="characters" autoComplete="off" autoCorrect="off" maxLength={20} placeholder="EURUSD, NAS100…" value={v.symbol ?? ''} aria-invalid={!!errors.symbol} onChange={(e) => set('symbol', e.target.value)} /></FieldShell>
              <Chips label="Instrumentos frecuentes" value={v.symbol ?? ''} options={(data?.symbols ?? []).map((x) => x.symbol)} onPick={(x) => set('symbol', x)} />
            </div>
            <Segmented label="Dirección" value={on.short ? 'short' : 'long'} options={[['long', 'Largo'], ['short', 'Corto']]} onChange={(k) => flag('short', k === 'short')} />
            <Segmented label="Resultado" value={on.open ? 'open' : on.lost ? 'lost' : 'won'} options={[['won', 'Ganada'], ['lost', 'Perdida'], ['open', 'Sigue abierta']]} onChange={(k) => { setDirty(true); setS((o) => ({ ...o, on: { ...o.on, open: k === 'open', lost: k === 'lost' } })); setErrors({}); }} />
            {!on.open && <Amount id={`${uid}-a`} label={on.lost ? 'Cuánto has perdido, sin comisiones' : 'Cuánto has ganado, sin comisiones'} value={v.amount ?? ''} onChange={(x) => set('amount', x)} error={errors.amount} currency={currency} />}
            <div className="space-y-2">
              <FieldShell id={`${uid}-r`} label="Riesgo asumido" error={errors.riskAmount} help={data?.risk ? undefined : 'Con él se calcula el resultado en R.'}><input id={`${uid}-r`} name="riskAmount" inputMode="decimal" className="input num" autoComplete="off" value={v.riskAmount ?? ''} onChange={(e) => set('riskAmount', e.target.value)} /></FieldShell>
              {data?.risk ? <Chips label="Último riesgo" value={v.riskAmount ?? ''} options={[String(data.risk).replace('.', ',')]} onPick={(x) => set('riskAmount', x)} /> : null}
            </div>
            <div className={clsx('grid gap-3', !on.open && 'min-[430px]:grid-cols-2')}>
              <FieldShell id={`${uid}-o`} label="Apertura" required error={errors.openedAt}><input id={`${uid}-o`} name="openedAt" type="datetime-local" className="input" value={v.openedAt} onChange={(e) => set('openedAt', e.target.value)} /></FieldShell>
              {!on.open && <FieldShell id={`${uid}-z`} label="Cierre" required error={errors.closedAt}><input id={`${uid}-z`} name="closedAt" type="datetime-local" className="input" value={v.closedAt ?? v.openedAt} onChange={(e) => set('closedAt', e.target.value)} /></FieldShell>}
            </div>
            <div className="space-y-2">
              <FieldShell id={`${uid}-e`} label="Estrategia" error={errors.setup}><input id={`${uid}-e`} name="setup" className="input" autoComplete="off" maxLength={60} value={v.setup ?? ''} onChange={(e) => set('setup', e.target.value)} /></FieldShell>
              <Chips label="Estrategias frecuentes" value={v.setup ?? ''} options={data?.setups ?? []} onPick={(x) => set('setup', x)} />
            </div>
            <label className="flex min-h-11 items-center gap-3 text-base"><input type="checkbox" className="check" checked={on.followedPlan} onChange={(e) => flag('followedPlan', e.target.checked)} />Seguí el plan</label>
            {accounts.length > 0 && <FieldShell id={`${uid}-n`} label="Cuenta vinculada" error={errors.accountId} help="Apunta el resultado neto en Finanzas."><select id={`${uid}-n`} name="accountId" className="input" value={account} onChange={(e) => set('accountId', e.target.value)}><option value="">Ninguna</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></FieldShell>}
          </>}
        </form>
      )}
      <ConfirmDialog open={leaving} title="¿Salir sin guardar?" confirm="Descartar" onConfirm={onClose} onClose={() => setLeaving(false)}>Lo que has escrito se perderá.</ConfirmDialog>
    </Sheet>
  );
}
