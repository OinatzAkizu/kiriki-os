import { describe, expect, it } from 'vitest';
import { accessAddress, deviceName } from '@/domain/access';
import { NOTICES, preferencesSchema, wants } from '@/domain/preferences';
import { serviceWorker } from '@/server/service-worker';

describe('dirección de acceso', () => {
  it('admite HTTPS, y HTTP solo dentro de la red de casa', () => {
    expect(accessAddress('equipo.red.ts.net')).toEqual({ url: 'https://equipo.red.ts.net', reach: 'private' });
    expect(accessAddress(' https://Equipo.red.ts.net/finanzas?x=1 ')).toEqual({ url: 'https://equipo.red.ts.net', reach: 'private' });
    expect(accessAddress('192.168.1.20:3000')).toEqual({ url: 'http://192.168.1.20:3000', reach: 'lan' });
    expect(accessAddress('http://172.20.0.3:3000')?.reach).toBe('lan');
    expect(accessAddress('http://localhost:3000')?.reach).toBe('local');
  });
  it('rechaza lo que mandaría la contraseña en claro o no es una dirección', () => {
    for (const bad of ['http://equipo.red.ts.net', 'http://8.8.8.8:3000', 'http://172.32.0.1', 'javascript:alert(1)', 'ftp://192.168.1.2', 'https://yo:clave@equipo.red.ts.net', 'equipo', '']) expect(accessAddress(bad), bad).toBeNull();
    expect(preferencesSchema.safeParse({ address: 'http://ejemplo.com' }).success).toBe(false);
  });
  it('reconoce los dispositivos habituales', () => {
    expect(deviceName('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36')).toEqual({ name: 'Chrome en Android', mobile: true });
    expect(deviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0')).toEqual({ name: 'Edge en Windows', mobile: false });
    expect(deviceName(null)).toEqual({ name: 'Dispositivo sin identificar', mobile: false });
  });
});

describe('avisos', () => {
  it('no llevan datos personales y respetan lo elegido', () => {
    for (const n of Object.values(NOTICES)) { expect(`${n.title} ${n.body}`).not.toMatch(/\d|€/); expect(n.url).toMatch(/^\/(?!\/)/); }
    expect(wants({}, 'approvals')).toBe(true);
    expect(wants({}, 'runs')).toBe(false);
    expect(wants({ notices: { approvals: false } }, 'approvals')).toBe(false);
  });
});

/** Ejecuta el trabajador real en un entorno mínimo y observa qué guarda. */
function run(build = 'v1') {
  const on: Record<string, (e: never) => void> = {};
  const stores = new Map<string, Map<string, Response>>([['kiriki-antigua', new Map()], ['otra-app', new Map()]]);
  let online = true;
  const shown: { title: string; options: { data: { url: string } } }[] = [];
  const caches = {
    keys: async () => [...stores.keys()], delete: async (k: string) => stores.delete(k),
    open: async (k: string) => { const s = stores.get(k) ?? new Map<string, Response>(); stores.set(k, s); return { match: async (r: { url: string }) => s.get(r.url)?.clone(), put: async (r: { url: string }, x: Response) => { s.set(r.url, x); } }; },
  };
  const self = { addEventListener: (k: string, f: (e: never) => void) => { on[k] = f; }, location: { origin: 'https://k.test' }, skipWaiting: () => { self.skipped = true; }, skipped: false, clients: { claim: async () => {} }, registration: { showNotification: async (title: string, options: never) => { shown.push({ title, options }); } } };
  const fetch = async () => { if (!online) throw new TypeError('sin red'); const r = new Response('contenido'); Object.defineProperty(r, 'type', { value: 'basic' }); return r; };
  new Function('self', 'caches', 'fetch', serviceWorker(build))(self, caches, fetch);
  const ask = async (path: string, init: { mode?: string; method?: string; origin?: string } = {}) => {
    let answer: Promise<Response> | null = null;
    const later: Promise<unknown>[] = [];
    on.fetch!({ request: { url: `${init.origin ?? 'https://k.test'}${path}`, method: init.method ?? 'GET', mode: init.mode ?? 'cors' }, respondWith: (p: Promise<Response>) => { answer = p; }, waitUntil: (p: Promise<unknown>) => later.push(p) } as never);
    const res = answer ? await (answer as Promise<Response>) : null;
    await Promise.all(later);
    return res;
  };
  const wait = async (k: string, extra: object) => { const p: Promise<unknown>[] = []; on[k]!({ ...extra, waitUntil: (x: Promise<unknown>) => p.push(x) } as never); await Promise.all(p); };
  return { self, stores, shown, ask, wait, offline: () => { online = false; }, saved: () => [...(stores.get(`kiriki-${build}`)?.keys() ?? [])] };
}

describe('trabajador de servicio', () => {
  it('guarda el programa y nunca páginas ni respuestas con datos', async () => {
    const w = run();
    for (const path of ['/api/export', '/api/pulse', '/finanzas?_rsc=abc', '/api/documents/1/file', '/manifest.webmanifest']) expect(await w.ask(path), path).toBeNull();
    expect(await w.ask('/api/records/transactions', { method: 'POST' })).toBeNull();
    expect(await w.ask('/_next/static/x.js', { origin: 'https://ajena.test' })).toBeNull();
    await w.ask('/finanzas', { mode: 'navigate' });
    await w.ask('/_next/static/chunks/a.js');
    await w.ask('/iconos/icono-192.png');
    expect(w.saved()).toEqual(['https://k.test/_next/static/chunks/a.js', 'https://k.test/iconos/icono-192.png']);
  });
  it('sin conexión sirve el programa y una página propia, sin datos', async () => {
    const w = run();
    await w.ask('/_next/static/chunks/a.js');
    w.offline();
    expect(await (await w.ask('/_next/static/chunks/a.js'))!.text()).toBe('contenido');
    const page = (await w.ask('/finanzas', { mode: 'navigate' }))!;
    expect(page.status).toBe(503);
    expect(await page.text()).toContain('No se puede llegar a KIRIKI');
    expect(await w.ask('/api/export', { mode: 'navigate' })).toBeNull();
  });
  it('la versión nueva espera a que se pida y al entrar limpia solo lo suyo', async () => {
    const w = run('v2');
    expect(w.self.skipped).toBe(false);
    await w.wait('message', { data: 'otra cosa' });
    expect(w.self.skipped).toBe(false);
    await w.wait('message', { data: 'actualizar' });
    expect(w.self.skipped).toBe(true);
    await w.wait('activate', {});
    expect([...w.stores.keys()]).toEqual(['otra-app']);
  });
  it('un aviso no puede abrir una dirección ajena', async () => {
    const w = run();
    for (const url of ['https://malo.test', '//malo.test', '/\\malo.test', 'javascript:1']) await w.wait('push', { data: { json: () => ({ title: 'x', url }) } });
    await w.wait('push', { data: { json: () => ({ title: 'x', url: '/bandeja' }) } });
    expect(w.shown.map((s) => s.options.data.url)).toEqual(['/', '/', '/', '/', '/bandeja']);
  });
});
