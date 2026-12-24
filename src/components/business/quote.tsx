'use client';
import { Copy, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { money, percent } from '@/domain/format';
import { quote } from '@/domain/quote';
import { formatDay } from '@/domain/time';
import { parseNumber } from '../records/form';
import { useRecords } from '../records/provider';
import { Button, IconButton } from '../ui/button';
import { Section, Sheetlike } from '../ui/display';
import { useToast } from '../ui/toast';

interface Line { concept: string; quantity: string; price: string; cost: string }
const blank: Line = { concept: '', quantity: '1', price: '', cost: '' };

export function QuoteCalculator() {
  const { currency, today, create } = useRecords();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [lines, setLines] = useState<Line[]>([{ ...blank }]);
  const [discount, setDiscount] = useState('0');
  const [vat, setVat] = useState('21');
  const n = (s: string) => { const v = parseNumber(s); return Number.isFinite(v) && v >= 0 ? v : 0; };
  const used = lines.filter((l) => l.concept.trim() || l.price.trim());
  const q = quote({ items: used.map((l) => ({ concept: l.concept, quantity: n(l.quantity), unitPrice: n(l.price), unitCost: l.cost.trim() ? n(l.cost) : undefined })), discountPercent: Math.min(100, n(discount)), vatPercent: Math.min(100, n(vat)) });
  const set = (i: number, k: keyof Line, v: string) => setLines(lines.map((l, x) => (x === i ? { ...l, [k]: v } : l)));
  const m = (v: number) => money(v, currency);
  const text = [title || 'Presupuesto', formatDay(today), '', ...q.lines.map((l) => `${l.concept || 'Concepto'}: ${l.quantity} × ${m(l.unitPrice)} = ${m(l.total)}`), '', ...(q.discount ? [`Descuento: −${m(q.discount)}`] : []), `Base imponible: ${m(q.base)}`, `IVA: ${m(q.vat)}`, `Total: ${m(q.total)}`].join('\n');
  return (
    <Sheetlike className="hairline-grid lg:grid-cols-12">
      <Section title="Líneas" className="lg:col-span-8">
        <label className="block text-xs text-text-2">Título<input className="input mt-1" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Web para…" /></label>
        <ul className="mt-4 space-y-3 md:space-y-2">
          {lines.map((l, i) => (
            <li key={i} className="grid grid-cols-[repeat(3,minmax(0,1fr))_auto] items-end gap-2 md:grid-cols-[minmax(0,1fr)_72px_104px_104px_auto]">
              {([['concept', 'Concepto', 'col-span-full md:col-span-1'], ['quantity', 'Cantidad', ''], ['price', 'Precio', ''], ['cost', 'Coste', '']] as const).map(([k, label, c]) => <label key={k} className={`${c} text-xs text-text-2`}><span className={i ? 'md:sr-only' : ''}>{label}</span><input className={`input mt-1 ${k === 'concept' ? '' : 'num text-right'}`} inputMode={k === 'concept' ? 'text' : 'decimal'} value={l[k]} onChange={(e) => set(i, k, e.target.value)} /></label>)}
              <IconButton label="Quitar línea" side="left" disabled={lines.length === 1} className="mb-0.5" onClick={() => setLines(lines.filter((_, x) => x !== i))}><X size={14} aria-hidden /></IconButton>
            </li>
          ))}
        </ul>
        <Button size="sm" className="mt-3" icon={<Plus size={13} aria-hidden />} onClick={() => setLines([...lines, { ...blank }])}>Añadir línea</Button>
        <p className="mt-4 text-xs text-text-3">El coste es opcional y solo lo ves tú: sirve para calcular el margen. No se incluye en el texto que copias.</p>
      </Section>
      <Section title="Totales" className="lg:col-span-4">
        <div className="grid grid-cols-2 gap-3"><label className="text-xs text-text-2">Descuento (%)<input className="input num mt-1" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} /></label><label className="text-xs text-text-2">IVA (%)<input className="input num mt-1" inputMode="decimal" value={vat} onChange={(e) => setVat(e.target.value)} /></label></div>
        <dl className="num mt-4 space-y-1.5 text-sm">{([['Subtotal', q.subtotal], ['Descuento', q.discount ? -q.discount : 0], ['Base imponible', q.base], ['IVA', q.vat]] as const).map(([k, v]) => <div key={k} className="flex justify-between"><dt className="text-text-2">{k}</dt><dd>{m(v)}</dd></div>)}<div className="flex items-baseline justify-between border-t border-line pt-2"><dt>Total</dt><dd className="text-xl font-[560]">{m(q.total)}</dd></div>{used.length > 0 && q.margin !== null && <div className="flex justify-between"><dt className="text-text-2">Margen</dt><dd className={q.margin < 0 ? 'text-neg' : 'text-pos'}>{m(q.margin)}{q.base > 0 && `, ${percent(q.margin / q.base, 0)}`}</dd></div>}</dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" disabled={!q.base} onClick={() => create('opportunities', { name: title || 'Presupuesto', kind: 'client', stage: 'proposal', value: q.base, cost: q.margin === null ? null : Math.max(0, Math.round((q.base - q.margin) * 100) / 100), notes: text })}>Guardar como oportunidad</Button>
          <Button disabled={!used.length} icon={<Copy size={14} aria-hidden />} onClick={() => navigator.clipboard.writeText(text).then(() => toast('Presupuesto copiado.'), () => toast('El navegador no ha permitido copiar.', true))}>Copiar texto</Button>
        </div>
      </Section>
    </Sheetlike>
  );
}
