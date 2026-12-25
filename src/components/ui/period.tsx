'use client';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { PERIOD_COOKIE, PERIODS, type PeriodKey } from '@/domain/period';

/** Filtro de periodo, común a todos los módulos. Va en la URL para poder compartirlo y se recuerda al cambiar de pantalla. */
export function PeriodFilter({ value }: { value: PeriodKey }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const pick = (k: string) => {
    document.cookie = `${PERIOD_COOKIE}=${k}; path=/; max-age=31536000; samesite=lax`;
    const next = new URLSearchParams(params);
    next.set('periodo', k);
    router.push(`${path}?${next}`, { scroll: false });
  };
  return <select aria-label="Periodo" value={value} onChange={(e) => pick(e.target.value)} className="input !w-auto">{Object.entries(PERIODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
}
