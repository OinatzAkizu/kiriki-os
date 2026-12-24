'use client';
import { useState } from 'react';
import { api, useAction } from '../api';
import { FieldShell, parseNumber } from '../records/form';
import { useRecords } from '../records/provider';
import { Button } from '../ui/button';

export function RiskForm({ capital, maxRisk }: { capital: number | null; maxRisk: number | null }) {
  const { currency } = useRecords();
  const { run, busy } = useAction();
  const show = (v: number | null) => (v === null ? '' : String(v).replace('.', ','));
  const [c, setC] = useState(show(capital));
  const [r, setR] = useState(show(maxRisk));
  const [error, setError] = useState<Record<string, string>>({});
  const save = () => {
    const read = (s: string) => (s.trim() ? parseNumber(s) : null);
    const [cv, rv] = [read(c), read(r)];
    const bad: Record<string, string> = {};
    if (cv !== null && !(cv > 0)) bad.c = 'Escribe un importe mayor que cero.';
    if (rv !== null && !(rv > 0 && rv <= 100)) bad.r = 'Escribe un porcentaje entre 0 y 100.';
    setError(bad);
    if (!Object.keys(bad).length) void run(() => api('/api/settings', 'PATCH', { preferences: { tradingCapital: cv, maxRiskPercent: rv } }), 'Límite de riesgo guardado.');
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} className="grid grid-cols-2 items-start gap-3">
      <FieldShell id="capital" label={`Capital (${currency})`} required error={error.c}><input id="capital" className="input num" inputMode="decimal" value={c} onChange={(e) => setC(e.target.value)} aria-invalid={!!error.c} /></FieldShell>
      <FieldShell id="riesgo" label="Riesgo por operación (%)" required error={error.r}><input id="riesgo" className="input num" inputMode="decimal" value={r} onChange={(e) => setR(e.target.value)} aria-invalid={!!error.r} /></FieldShell>
      <Button type="submit" busy={busy} className="col-span-2 justify-self-start">Guardar límite</Button>
    </form>
  );
}
