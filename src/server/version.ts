import 'server-only';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let cached: string | null = null;
/** Identificador de la compilación en marcha: cambia con cada actualización. */
export function buildId(): string {
  if (cached) return cached;
  try { cached = readFileSync(join(/* turbopackIgnore: true */ process.cwd(), '.next', 'BUILD_ID'), 'utf8').trim(); } catch { cached = 'desarrollo'; }
  return cached;
}
