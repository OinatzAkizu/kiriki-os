import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { connectAi, PASSWORD, post, signUp, watch } from './ayudas';

const UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
/** Un teléfono con su propia sesión: entra con correo y contraseña, no hereda la del ordenador. */
async function phone(browser: Browser, width: number, email: string): Promise<Page> {
  const context = await browser.newContext({ baseURL: 'http://localhost:3100', viewport: { width, height: 800 }, isMobile: true, hasTouch: true, userAgent: UA, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
  const page = await context.newPage();
  await page.goto('/finanzas');
  await expect(page).toHaveURL(/entrar/);
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).tap();
  await expect(page.getByRole('navigation', { name: 'Accesos rápidos' })).toBeVisible();
  return page;
}
const bar = (page: Page) => page.getByRole('navigation', { name: 'Accesos rápidos' });
const sheet = (page: Page) => page.getByRole('dialog');
const ready = (page: Page) => page.evaluate(async () => { await navigator.serviceWorker.ready; });

for (const width of [360, 390, 430]) test.describe(`teléfono de ${width} px`, () => {
  test('entrar, preguntar a un agente, apuntar una operación y ver el patrimonio en los dos dispositivos', async ({ page: desktop, browser }) => {
    test.setTimeout(60_000);
    const email = await signUp(desktop);
    await connectAi(desktop);
    await post(desktop, '/api/records/accounts', { name: 'Fondeo', openingBalance: 1000 });
    await desktop.goto('/trading');
    const mobile = await phone(browser, width, email);
    const errors = watch(mobile);

    await bar(mobile).getByRole('link', { name: 'Asistente' }).tap();
    await mobile.getByRole('textbox', { name: 'Mensaje' }).fill('Hola');
    await mobile.getByRole('button', { name: 'Enviar' }).tap();
    await expect(mobile.getByText('¿En qué más te ayudo?')).toBeVisible();

    await bar(mobile).getByRole('button', { name: 'Registrar' }).tap();
    await sheet(mobile).getByRole('button', { name: 'Operación' }).tap();
    await sheet(mobile).getByRole('textbox', { name: 'Instrumento' }).fill('nas100');
    await sheet(mobile).getByRole('radio', { name: 'Corto' }).tap();
    await sheet(mobile).getByRole('radio', { name: 'Perdida' }).tap();
    await sheet(mobile).getByLabel(/Cuánto has perdido/).fill('45,50');
    await sheet(mobile).getByLabel(/Cuenta vinculada/).selectOption({ label: 'Fondeo' });
    await sheet(mobile).getByRole('button', { name: 'Guardar operación' }).tap();
    await expect(sheet(mobile)).toHaveCount(0);

    // El ordenador no se ha tocado: la operación llega sola.
    await expect(desktop.getByRole('cell', { name: 'NAS100', exact: true })).toBeVisible({ timeout: 12_000 });
    await expect(desktop.getByRole('cell', { name: 'Corto' })).toBeVisible();

    await bar(mobile).getByRole('link', { name: 'Inicio' }).tap();
    await expect(mobile.getByText('954,50 €').first()).toBeVisible();
    await mobile.goto('/finanzas?vista=movimientos');
    await expect(mobile.getByRole('group', { name: /ovimientos/ }).getByText('−45,50 €')).toBeVisible();
    expect(errors).toEqual([]);
    await mobile.context().close();
  });

  test('un encargo hecho en el ordenador se aprueba desde el teléfono', async ({ page: desktop, browser }) => {
    test.setTimeout(60_000);
    const email = await signUp(desktop);
    await connectAi(desktop);
    await post(desktop, '/api/records/tasks', { title: 'Llamar al club' });
    const mobile = await phone(browser, width, email);
    await desktop.goto('/asistente');
    await desktop.getByRole('textbox', { name: 'Mensaje' }).fill('elimina esa tarea');
    await desktop.keyboard.press('Enter');
    await expect(desktop.getByRole('button', { name: 'Aprobar' })).toBeVisible();

    await expect(bar(mobile).getByRole('link', { name: /Bandeja/ })).toContainText('1', { timeout: 12_000 });
    await bar(mobile).getByRole('link', { name: /Bandeja/ }).tap();
    const approve = mobile.getByRole('button', { name: 'Aprobar' });
    await expect(approve).toBeVisible();
    expect((await approve.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await (await mobile.request.get('/api/export')).json()).tareas).toHaveLength(1);
    await approve.tap();
    await expect(desktop.getByText('Listo.')).toBeVisible({ timeout: 12_000 });
    await expect(desktop.getByRole('button', { name: 'Aprobar' })).toHaveCount(0);
    expect((await (await mobile.request.get('/api/export')).json()).tareas).toHaveLength(0);
    await mobile.context().close();
  });

  test('sin conexión no se pierde lo escrito, no se duplica y no quedan datos guardados en el teléfono', async ({ page: desktop, browser }) => {
    test.setTimeout(60_000);
    const email = await signUp(desktop);
    await post(desktop, '/api/records/accounts', { name: 'Banco', openingBalance: 100 });
    const mobile = await phone(browser, width, email);
    await ready(mobile);
    await mobile.goto('/finanzas');
    await bar(mobile).getByRole('button', { name: 'Registrar' }).tap();
    await sheet(mobile).getByRole('button', { name: 'Gasto' }).tap();
    await sheet(mobile).getByLabel('Importe').fill('8,20');
    await sheet(mobile).getByRole('group', { name: 'Categorías frecuentes' }).getByRole('button').first().tap();
    await mobile.context().setOffline(true);
    await sheet(mobile).getByRole('button', { name: 'Guardar gasto' }).tap();
    await expect(sheet(mobile).getByRole('alert')).toContainText('No hay conexión con KIRIKI');
    await expect(mobile.getByText('Sin conexión con KIRIKI.')).toBeAttached({ timeout: 12_000 });
    await mobile.context().setOffline(false);
    await expect(mobile.getByText('Sin conexión con KIRIKI.')).toHaveCount(0, { timeout: 12_000 });
    await sheet(mobile).getByRole('button', { name: 'Guardar gasto' }).tap();
    await expect(sheet(mobile)).toHaveCount(0);
    expect((await (await mobile.request.get('/api/export')).json()).movimientos).toHaveLength(1);

    await mobile.goto('/finanzas?vista=movimientos');
    const saved = await mobile.evaluate(async () => { const out: string[] = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname); return out; });
    expect(saved.filter((p) => !/^\/(_next\/static|iconos)\//.test(p))).toEqual([]);

    // Abrir la aplicación sin poder llegar al ordenador explica qué pasa, sin enseñar nada guardado.
    await mobile.context().setOffline(true);
    await mobile.goto('/finanzas');
    await expect(mobile.getByRole('heading', { name: 'No se puede llegar a KIRIKI' })).toBeVisible();
    await expect(mobile.getByText('8,20')).toHaveCount(0);
    await mobile.context().setOffline(false);
    await mobile.getByRole('link', { name: 'Volver a intentarlo' }).tap();
    await expect(bar(mobile)).toBeVisible();
    await mobile.context().close();
  });

  test('actualizar la versión conserva lo que se estaba escribiendo', async ({ page: desktop, browser }) => {
    test.setTimeout(60_000);
    const email = await signUp(desktop);
    await connectAi(desktop);
    await post(desktop, '/api/records/accounts', { name: 'Banco', openingBalance: 100 });
    const mobile = await phone(browser, width, email);
    await ready(mobile);
    // El servidor anuncia otra compilación; el resto del recorrido es el real. Se hace dentro de la página porque
    // `route` no ve siempre las peticiones de una página que ya controla un trabajador de servicio.
    await mobile.evaluate(() => { const real = window.fetch; window.fetch = (...a) => (a[0] === '/api/pulse' ? Promise.resolve(Response.json({ build: 'version-nueva', mark: 'x' })) : real(...a)); });
    await bar(mobile).getByRole('link', { name: 'Asistente' }).tap();
    await mobile.getByRole('textbox', { name: 'Mensaje' }).fill('Una pregunta a medias');
    await expect(mobile.getByText('Hay una versión nueva.')).toBeVisible({ timeout: 12_000 });
    await mobile.getByRole('button', { name: 'Actualizar' }).tap();
    await expect(mobile.getByText('Hay una versión nueva.')).toHaveCount(0);
    await expect(mobile.getByRole('textbox', { name: 'Mensaje' })).toHaveValue('Una pregunta a medias');

    await bar(mobile).getByRole('button', { name: 'Registrar' }).tap();
    await sheet(mobile).getByRole('button', { name: 'Ingreso' }).tap();
    await sheet(mobile).getByLabel('Importe').fill('33,10');
    await sheet(mobile).getByRole('textbox', { name: 'Categoría' }).fill('Clases');
    // El teléfono descarta la aplicación en segundo plano y la vuelve a cargar.
    await mobile.reload();
    await expect(sheet(mobile).getByLabel('Importe')).toHaveValue('33,10');
    await expect(sheet(mobile).getByRole('radio', { name: 'Ingreso' })).toBeChecked();
    await sheet(mobile).getByRole('button', { name: 'Guardar ingreso' }).tap();
    await expect(sheet(mobile)).toHaveCount(0);
    await bar(mobile).getByRole('link', { name: 'Inicio' }).tap();
    await expect(mobile.getByText('133,10 €').first()).toBeVisible();
    await mobile.context().close();
  });
});

test('se puede instalar: el navegador no pone ningún reparo', async () => {
  // Un perfil de verdad: en una ventana de incógnito no se puede instalar nada.
  const dir = mkdtempSync(join(tmpdir(), 'kiriki-perfil-'));
  const context = await chromium.launchPersistentContext(dir, { baseURL: 'http://localhost:3100', viewport: { width: 390, height: 844 }, locale: 'es-ES' });
  try {
    const page = await context.newPage();
    await signUp(page);
    await ready(page);
    await page.reload();
    const cdp = await context.newCDPSession(page);
    expect((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([]);
    const { errors, data } = await cdp.send('Page.getAppManifest');
    expect(errors).toEqual([]);
    const m = JSON.parse(data!) as { display: string; start_url: string; icons: { src: string }[]; shortcuts: { url: string }[] };
    expect(m).toMatchObject({ display: 'standalone', start_url: '/' });
    for (const { src } of m.icons) expect((await page.request.get(src)).headers()['content-type'], src).toBe('image/png');
    expect(m.shortcuts.map((s) => s.url)).toContain('/?registrar=gasto');
  } finally { await context.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('ajustes del móvil: código QR, dirección no segura rechazada y cierre de otra sesión', async ({ page: desktop, browser }) => {
  const email = await signUp(desktop);
  const mobile = await phone(browser, 390, email);
  await desktop.goto('/configuracion?vista=movil&direccion=http%3A%2F%2F192.168.1.20%3A3000');
  await expect(desktop.getByRole('img', { name: 'Código QR que abre http://192.168.1.20:3000' })).toBeVisible();
  await expect(desktop.getByText(/sin cifrar/)).toBeVisible();
  await desktop.getByLabel('Dirección').fill('http://equipo.red.ts.net');
  await expect(desktop.getByText(/solo se admite https/)).toBeVisible();
  await desktop.getByLabel('Dirección').fill('equipo.red.ts.net');
  await desktop.getByRole('button', { name: 'Guardar dirección' }).click();
  await expect(desktop.getByLabel('Dirección')).toHaveValue('https://equipo.red.ts.net');
  await desktop.getByRole('button', { name: 'Cerrar la sesión de Chrome en Android' }).click();
  await desktop.getByRole('dialog').getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(desktop.getByText('Chrome en Android')).toHaveCount(0);
  await expect(mobile).toHaveURL(/entrar/, { timeout: 12_000 });
  await mobile.context().close();
});
