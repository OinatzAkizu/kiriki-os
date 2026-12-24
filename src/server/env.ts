import 'server-only';
import { z } from 'zod';

const flag = (fallback: boolean) => z.enum(['true', 'false', '']).optional().transform((v) => (v ? v === 'true' : fallback));

const schema = z.object({
  DATABASE_URL: z.string().min(1, 'Falta DATABASE_URL.'),
  KIRIKI_ENCRYPTION_KEY: z.string().optional(),
  KIRIKI_ALLOW_SIGNUPS: flag(false),
  KIRIKI_INLINE_WORKER: flag(true),
  KIRIKI_ALLOW_PRIVATE_AI_HOSTS: z.enum(['true', 'false', '']).optional(),
  NODE_ENV: z.string().default('development'),
});

let cached: z.infer<typeof schema> | null = null;
export function env() {
  if (cached) return cached;
  const r = schema.safeParse(process.env);
  if (!r.success) throw new Error(`Configuración no válida: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join(' ')}`);
  cached = r.data;
  return cached;
}
