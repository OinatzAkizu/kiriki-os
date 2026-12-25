'use client';
import { Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type ReactNode } from 'react';
import { ENTITIES, type EntityKey, type Field } from '@/domain/entities';
import { api, ApiError, useAttempt } from '../api';
import { useDraft } from '../draft';
import { Button, IconButton } from '../ui/button';
import { ConfirmDialog, Sheet } from '../ui/dialog';
import { ErrorNote } from '../ui/display';
import { useToast } from '../ui/toast';
import { useRecords } from './provider';

type Values = Record<string, unknown>;

export function FieldShell({ id, label, help, error, required, wide, children }: { id: string; label: string; help?: string; error?: string; required?: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'sm:col-span-2' : 'min-w-0'}>
      <label htmlFor={id} className="mb-1 block text-xs text-text-2">{label}{!required && <span className="text-text-3"> (opcional)</span>}</label>
      {children}
      {error ? <p id={`${id}-m`} className="mt-1 text-xs text-neg">{error}</p> : help ? <p id={`${id}-m`} className="mt-1 text-xs text-text-3">{help}</p> : null}
    </div>
  );
}

const toText = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v));
/** Admite 1.234,56 y 1234.56 */
export const parseNumber = (s: string): number => {
  const x = s.replace(/[\s€%]/g, '').replace('−', '-');
  if (!x) return Number.NaN;
  return Number(x.includes(',') ? x.replace(/\./g, '').replace(',', '.') : x);
};

function Control({ name, f, id, value, set, values, error }: { name: string; f: Field; id: string; value: unknown; set: (v: unknown) => void; values: Values; error?: string }) {
  const { refs, currency } = useRecords();
  const [tag, setTag] = useState('');
  const common = { id, name, className: 'input', 'aria-invalid': !!error, 'aria-describedby': error || f.help ? `${id}-m` : undefined, required: f.required };
  switch (f.type) {
    case 'textarea': return <textarea {...common} rows={3} value={toText(value)} placeholder={f.placeholder} onChange={(e) => set(e.target.value)} />;
    case 'select': return (
      <select {...common} value={toText(value)} onChange={(e) => set(f.numeric ? Number(e.target.value) : e.target.value)}>
        {!f.required && f.default === undefined && <option value="">Sin indicar</option>}
        {Object.entries(f.options).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    );
    case 'ref': {
      const options = (refs[f.entity] ?? []).filter((o) => (f.entity !== 'milestones' || o.parent === values.projectId) && (f.entity !== 'recurring' || o.kind === values.kind));
      const missing = value && !options.some((o) => o.id === value);
      return (
        <>
          <select {...common} value={toText(value)} onChange={(e) => set(e.target.value || null)}>
            <option value="">{options.length ? (f.required ? 'Elige una opción' : 'Ninguno') : `No hay ${ENTITIES[f.entity].many}`}</option>
            {missing ? <option value={String(value)}>Selección actual (archivada)</option> : null}
            {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          {!options.length && f.entity === 'accounts' && !error && <p className="mt-1 text-xs text-text-3">Crea antes una cuenta en Finanzas.</p>}
        </>
      );
    }
    case 'boolean': return <input type="checkbox" id={id} name={name} checked={!!value} onChange={(e) => set(e.target.checked)} className="check" />;
    case 'tags': {
      const tags = (value as string[] | undefined) ?? [];
      const add = (x: string) => { const v = x.trim(); if (v && !tags.includes(v)) set([...tags, v]); setTag(''); };
      const other = f.suggest.filter((s) => !tags.includes(s));
      return (
        <div>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((x) => <span key={x} className="inline-flex h-7 items-center gap-1 rounded-sm bg-raised pr-1 pl-2 text-xs">{x}<button type="button" aria-label={`Quitar ${x}`} onClick={() => set(tags.filter((k) => k !== x))} className="grid size-5 place-items-center rounded-sm text-text-2 hover:text-text"><X size={12} aria-hidden /></button></span>)}
            {other.map((x) => <button key={x} type="button" onClick={() => add(x)} className="h-7 rounded-sm border border-dashed border-line-strong px-2 text-xs text-text-2 hover:text-text">{x}</button>)}
          </div>
          <input id={id} value={tag} onChange={(e) => setTag(e.target.value)} onBlur={() => add(tag)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(tag); } }} className="input mt-2" placeholder="Escribe otro y pulsa Intro" />
        </div>
      );
    }
    case 'number': {
      const unit = f.unit === 'money' ? currency : f.unit === 'percent' ? '%' : f.unit;
      return <div className="relative"><input {...common} inputMode="decimal" value={toText(value)} placeholder={f.placeholder} onChange={(e) => set(e.target.value)} className={`input num ${unit ? 'pr-11' : ''}`} />{unit && <span aria-hidden className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-text-3">{unit}</span>}</div>;
    }
    default: {
      const type = { text: 'text', url: 'url', time: 'time', date: 'date', datetime: 'datetime-local' }[f.type];
      const list = f.type === 'text' && f.suggest ? `${id}-l` : undefined;
      return <><input {...common} type={type} list={list} value={toText(value)} placeholder={f.placeholder ?? (f.type === 'url' ? 'https://' : undefined)} onChange={(e) => set(e.target.value)} autoComplete="off" />{list && f.type === 'text' && <datalist id={list}>{f.suggest!.map((s) => <option key={s} value={s} />)}</datalist>}</>;
    }
  }
}

export function RecordSheet({ entity, id, values: initial, draft, onClose, onDelete }: { entity: EntityKey; id?: string; values: Values; draft?: Values; onClose: () => void; onDelete: (title: string) => void }) {
  const def = ENTITIES[entity];
  const { today, refs } = useRecords();
  const router = useRouter();
  const toast = useToast();
  const uid = useId();
  const form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Values>(() => {
    const v: Values = {};
    for (const [n, f] of Object.entries(def.fields)) {
      const d = f.default === 'today' ? (f.type === 'datetime' ? `${today}T10:00` : today) : f.default;
      // Con una sola opción posible en un campo obligatorio, elegirla sería un trámite.
      const only = f.type === 'ref' && f.required && refs[f.entity]?.length === 1 ? refs[f.entity]![0]!.id : null;
      v[n] = initial[n] !== undefined ? initial[n] : id ? null : (d ?? only);
    }
    return { ...v, ...draft };
  });
  const attempt = useAttempt();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(!!draft);
  const [leaving, setLeaving] = useState(false);
  useDraft('registro', dirty ? { entity, id, values: initial, draft: values } : null);
  const shown = Object.entries(def.fields).filter(([, f]) => !f.showIf || f.showIf.in.includes(values[f.showIf.field] as string));
  const close = () => (dirty ? setLeaving(true) : onClose());

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const out: Values = {};
    const bad: Record<string, string> = {};
    for (const [n, f] of shown) {
      let v = values[n];
      if (typeof v === 'string' && !v.trim()) v = null;
      if (f.type === 'number' && typeof v === 'string') { v = parseNumber(v); if (Number.isNaN(v)) bad[n] = 'Escribe un número.'; }
      if (f.required && (v === null || v === undefined)) bad[n] = 'Este dato es obligatorio.';
      out[n] = v ?? null;
    }
    const focusFirst = (errs: Record<string, string>) => { const n = shown.find(([k]) => errs[k])?.[0]; if (n) (form.current?.elements.namedItem(n) as HTMLElement | null)?.focus?.(); };
    if (Object.keys(bad).length) { setErrors(bad); focusFirst(bad); return; }
    setBusy(true);
    setFailure('');
    try {
      await api(id ? `/api/records/${entity}/${id}` : `/api/records/${entity}`, id ? 'PATCH' : 'POST', out, id ? undefined : attempt(out));
      toast(id ? 'Cambios guardados.' : 'Guardado.');
      onClose();
      router.refresh();
    } catch (x) {
      const fields = x instanceof ApiError ? x.fields : {};
      setErrors(fields);
      if (!shown.some(([n]) => fields[n])) setFailure((x as Error).message);
      focusFirst(fields);
      setBusy(false);
    }
  };

  const title = String(initial[def.titleField] ?? def.one);
  return (
    <Sheet open onClose={close} title={id ? `Editar ${def.one}` : def.newLabel} footer={
      <>
        <Button type="submit" form={uid} variant="primary" busy={busy}>{id ? 'Guardar cambios' : 'Guardar'}</Button>
        <Button variant="ghost" onClick={close}>Cancelar</Button>
        {id && <IconButton label="Eliminar" side="top" className="ml-auto hover:!text-neg" onClick={() => onDelete(title.slice(0, 80))}><Trash2 size={15} aria-hidden /></IconButton>}
      </>
    }>
      <form id={uid} ref={form} onSubmit={save} noValidate className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
        {failure && <div className="sm:col-span-2"><ErrorNote>{failure}</ErrorNote></div>}
        {shown.map(([n, f]) => {
          const fid = `${uid}-${n}`;
          const set = (v: unknown) => { setDirty(true); setValues((x) => ({ ...x, [n]: v, ...(n === 'projectId' && 'milestoneId' in x ? { milestoneId: null } : {}), ...(n === 'kind' && 'recurringId' in x ? { recurringId: null } : {}) })); if (errors[n]) setErrors(({ [n]: _, ...rest }) => rest); };
          const control = <Control name={n} f={f} id={fid} value={values[n]} set={set} values={values} error={errors[n]} />;
          return f.type === 'boolean'
            ? <div key={n} className="flex min-h-8 items-center gap-2 self-end">{control}<label htmlFor={fid} className="text-sm">{f.label}</label></div>
            : <FieldShell key={n} id={fid} label={f.label} help={f.help} error={errors[n]} required={f.required || f.type === 'select' || f.default !== undefined} wide={f.wide}>{control}</FieldShell>;
        })}
      </form>
      <ConfirmDialog open={leaving} title="¿Salir sin guardar?" confirm="Descartar cambios" onConfirm={onClose} onClose={() => setLeaving(false)}>Los cambios de este formulario se perderán.</ConfirmDialog>
    </Sheet>
  );
}
