import { round2, sum } from './format';

export interface QuoteItem { concept: string; quantity: number; unitPrice: number; unitCost?: number }

/** Totales de un presupuesto. El margen solo existe si se conoce el coste de todas las líneas. */
export function quote<T extends QuoteItem>(q: { items: T[]; discountPercent: number; vatPercent: number }) {
  const lines = q.items.map((x) => ({ ...x, total: round2(x.quantity * x.unitPrice) }));
  const subtotal = sum(lines.map((x) => x.total));
  const discount = round2((subtotal * q.discountPercent) / 100);
  const base = round2(subtotal - discount);
  const vat = round2((base * q.vatPercent) / 100);
  const known = q.items.every((x) => x.unitCost !== undefined);
  const cost = round2(q.items.reduce((a, x) => a + x.quantity * (x.unitCost ?? 0), 0));
  return { lines, subtotal, discount, base, vat, total: round2(base + vat), margin: known ? round2(base - cost) : null };
}
