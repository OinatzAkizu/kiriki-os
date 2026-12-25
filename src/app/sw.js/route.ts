import { buildId } from '@/server/version';
import { serviceWorker } from '@/server/service-worker';

export const dynamic = 'force-dynamic';
/** El contenido cambia con cada compilación: así el navegador sabe que hay una versión nueva. */
export const GET = () => new Response(serviceWorker(buildId()), {
  headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache', 'service-worker-allowed': '/', 'content-security-policy': "default-src 'self'; script-src 'none'", 'x-content-type-options': 'nosniff' },
});
