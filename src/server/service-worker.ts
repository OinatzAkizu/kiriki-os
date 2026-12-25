import 'server-only';

const OFFLINE = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0c1015"><title>Sin conexión | KIRIKI OS</title><style>
:root{color-scheme:light dark}body{margin:0;min-height:100dvh;display:grid;place-items:center;background:light-dark(#fafafb,#0c1015);color:light-dark(#17191c,#f1f4f8);font:15px/23px system-ui,sans-serif}
main{max-width:320px;padding:24px}h1{font-size:20px;line-height:28px;margin:20px 0 8px}p{margin:0 0 8px;color:light-dark(#5c616c,#9aa6b5)}ul{margin:0 0 20px;padding-left:18px;color:light-dark(#5c616c,#9aa6b5)}a{display:inline-flex;align-items:center;height:44px;padding:0 16px;border-radius:6px;background:light-dark(#17191c,#d0f278);color:light-dark(#fff,#12170a);text-decoration:none;font-weight:560}
</style></head><body><main><svg width="40" height="40" viewBox="0 0 20 20" fill="light-dark(#5a7310,#d0f278)" aria-hidden="true"><rect x="2" y="8" width="4" height="6" rx="1.5"/><rect x="8" y="2" width="4" height="12" rx="1.5"/><rect x="14" y="5" width="4" height="9" rx="1.5"/><rect x="2" y="15.5" width="16" height="2.5" rx="1.25"/></svg>
<h1>No se puede llegar a KIRIKI</h1><p>Tus datos están a salvo en tu ordenador. Para volver a verlos comprueba que:</p><ul><li>El ordenador está encendido y con Docker en marcha.</li><li>Este dispositivo tiene conexión.</li><li>Tailscale está activado aquí, si lo usas para entrar desde fuera.</li></ul><a href="/">Volver a intentarlo</a></main></body></html>`;

/**
 * Trabajador de servicio. Guarda únicamente el programa (código, tipografías e iconos con nombre inmutable).
 * Las páginas y las respuestas de la API llevan datos personales: ni se interceptan ni se copian al dispositivo.
 */
export const serviceWorker = (build: string): string => `'use strict';
const CACHE = ${JSON.stringify(`kiriki-${build}`)};
const PROGRAM = /^\\/(_next\\/static\\/|iconos\\/)/;
const OFFLINE = ${JSON.stringify(OFFLINE)};

// La versión nueva espera: solo entra cuando la persona pulsa «Actualizar».
self.addEventListener('message', (e) => { if (e.data === 'actualizar') self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('kiriki-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && !url.pathname.startsWith('/api/')) {
    e.respondWith(fetch(request).catch(() => new Response(OFFLINE, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" } })));
    return;
  }
  if (!PROGRAM.test(url.pathname)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;
    const res = await fetch(request);
    if (res.ok && res.type === 'basic') e.waitUntil(cache.put(request, res.clone()));
    return res;
  })());
});

const safePath = (u) => (typeof u === 'string' && /^\\/(?![\\/\\\\])/.test(u) ? u : '/');
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(m.title || 'KIRIKI OS', { body: m.body || 'Abre la aplicación para verlo.', tag: m.tag || 'kiriki', renotify: true, icon: '/iconos/icono-192.png', badge: '/iconos/insignia-96.png', lang: 'es', data: { url: safePath(m.url) } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = safePath(e.notification.data && e.notification.data.url);
  e.waitUntil((async () => {
    for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
      await c.focus();
      c.postMessage({ type: 'abrir', url });
      return;
    }
    await self.clients.openWindow(url);
  })());
});
`;
