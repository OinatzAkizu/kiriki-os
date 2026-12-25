import 'server-only';
import { cookies } from 'next/headers';
import { isPeriod, PERIOD_COOKIE, periodOf, type Period, type PeriodKey } from '@/domain/period';
import type { Day } from '@/domain/time';

/** Periodo elegido: primero la URL, después el último que se usó y, si no hay ninguno, el propio de la pantalla. */
export async function readPeriod(search: Promise<Record<string, string | string[] | undefined>>, today: Day, fallback: PeriodKey): Promise<Period> {
  const asked = (await search).periodo;
  const saved = (await cookies()).get(PERIOD_COOKIE)?.value;
  const key = typeof asked === 'string' && isPeriod(asked) ? asked : isPeriod(saved) ? saved : fallback;
  return periodOf(key, today);
}
