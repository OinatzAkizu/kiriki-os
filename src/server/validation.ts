import 'server-only';
import { z } from 'zod';

z.config(z.locales.es());

export function fieldErrors(e: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of e.issues) {
    const k = i.code === 'unrecognized_keys' ? i.keys.join(', ') : i.path.join('.');
    out[k] ??= i.code === 'unrecognized_keys' ? 'Este campo no existe.' : i.message;
  }
  return out;
}
