import { authed, idParam } from '@/server/http';
import { loadRun } from '@/server/services/runs';

export const dynamic = 'force-dynamic';
const LIFE = 5 * 60_000;

/** Envía el árbol completo cada vez que cambia. Se lee de la base de datos: da igual qué proceso ejecute el agente. */
export const GET = authed(async (user, req, params) => {
  const id = idParam(params);
  await loadRun(user.id, id);
  const encoder = new TextEncoder();
  const until = Date.now() + LIFE;
  const stream = new ReadableStream<Uint8Array>({
    async start(c) {
      let last = '';
      let quiet = 0;
      try {
        while (!req.signal.aborted && Date.now() < until) {
          const run = await loadRun(user.id, id);
          const now = JSON.stringify(run);
          if (now !== last) {
            c.enqueue(encoder.encode(`data: ${now}\n\n`));
            last = now;
            quiet = 0;
          } else if ((quiet += 1) % 40 === 0) c.enqueue(encoder.encode(': vivo\n\n'));
          if (['done', 'failed', 'cancelled'].includes(run.status)) break;
          await new Promise((r) => setTimeout(r, quiet > 20 ? 1000 : 300));
        }
        c.close();
      } catch {
        // El navegador se ha ido o la ejecución se ha borrado: EventSource decide si reconecta.
        try { c.close(); } catch { /* ya cerrado */ }
      }
    },
  });
  return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' } });
});
