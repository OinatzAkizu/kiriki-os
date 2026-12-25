import { startEvaluation } from '@/server/ai/evaluate';
import { ctxOf } from '@/server/context';
import { idParam, json, owned } from '@/server/http';

/** Empieza la prueba de capacidades. El avance se guarda en el proveedor. */
export const POST = owned(async (user, _req, params) => {
  const run = await startEvaluation(ctxOf(user), idParam(params));
  run().catch((e: unknown) => console.error('[proveedor]', e));
  return json({ ok: true }, 202);
});
