import { expect, test, type Page } from '@playwright/test';

let n = 0;
/** Cada prueba usa su propia cuenta: así comprueban también la separación de datos. */
async function signUp(page: Page) {
  await page.goto('/registro');
  await page.getByLabel('Nombre').fill('Prueba');
  await page.getByLabel('Correo').fill(`p${Date.now()}-${process.pid}-${(n += 1)}@example.com`);
  await page.getByLabel('Contraseña').fill('una-clave-larga-1');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('heading', { name: /empecemos por tus datos/ })).toBeVisible();
}
const post = async (page: Page, path: string, data: unknown) => {
  const r = await page.request.post(path, { data, headers: { origin: 'http://localhost:3100' } });
  expect(r.ok(), `${path}: ${await r.text()}`).toBe(true);
  return (await r.json()) as Record<string, string>;
};
const connectAi = (page: Page) => post(page, '/api/providers', { kind: 'openai_compatible', label: 'IA de prueba', baseUrl: 'http://127.0.0.1:4010/v1', model: 'modelo-de-prueba', isDefault: true });
const say = async (page: Page, text: string) => { await page.getByRole('textbox', { name: 'Mensaje' }).fill(text); await page.keyboard.press('Enter'); };

test('sin sesión no se ve nada y la contraseña incorrecta se rechaza', async ({ page }) => {
  await page.goto('/finanzas');
  await expect(page).toHaveURL(/entrar/);
  await page.getByLabel('Correo').fill('nadie@example.com');
  await page.getByLabel('Contraseña').fill('no-es-esta-clave');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\S/ }).first()).toBeVisible();
  expect((await page.request.get('/api/export')).status()).toBe(401);
});

test('crear cuenta y gasto desde los formularios actualiza el centro de operaciones', async ({ page }) => {
  await signUp(page);
  await page.getByRole('button', { name: 'Nueva cuenta' }).click();
  await page.getByRole('dialog').getByLabel(/^Nombre/).fill('Banco');
  await page.getByRole('dialog').getByLabel(/Saldo/).first().fill('1.500,50');
  await page.getByRole('dialog').getByRole('button', { name: /Guardar|Crear/ }).click();
  await expect(page.getByRole('heading', { name: 'Patrimonio' })).toBeVisible();
  await expect(page.getByText('1.500,50 €').first()).toBeVisible();
  await page.goto('/finanzas?vista=movimientos');
  await page.getByRole('button', { name: 'Nuevo movimiento' }).first().click();
  await page.getByRole('dialog').getByLabel(/Importe/).fill('100,25');
  await page.getByRole('dialog').getByLabel(/Categoría/).fill('Comida');
  await page.getByRole('dialog').getByRole('button', { name: /Guardar|Crear/ }).click();
  await expect(page.getByRole('cell', { name: '−100,25 €' })).toBeVisible();
  await page.goto('/');
  await expect(page.getByText('1.400,25 €').first()).toBeVisible();
});

test('un partido cobrado entra una sola vez en Finanzas', async ({ page }) => {
  await signUp(page);
  const account = await post(page, '/api/records/accounts', { name: 'Banco', openingBalance: 0, openingDate: '2026-01-01' });
  const match = await post(page, '/api/records/matches', { homeTeam: 'Norte', awayTeam: 'Sur', competition: 'Liga', startsAt: '2026-01-10T10:00', status: 'done', fee: 40, travelAmount: 5, accountId: account.id, paidAt: '2026-01-20' });
  await page.request.patch(`/api/records/matches/${match.id}`, { data: { fee: 50 }, headers: { origin: 'http://localhost:3100' } });
  await page.goto('/finanzas?vista=movimientos');
  await expect(page.getByText('Desde Arbitraje').first()).toBeVisible();
  await page.goto('/finanzas');
  await expect(page.getByText('55,00 €').first()).toBeVisible();
});

test('KIRIKI coordina a varios agentes y muestra resultados y fuentes', async ({ page }) => {
  await signUp(page);
  await connectAi(page);
  await post(page, '/api/demo', {});
  await page.goto('/asistente');
  await say(page, 'Prepara el plan de la semana');
  await expect(page.getByText('cobrar los partidos pendientes')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('3 agentes consultados')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Situación financiera' })).toBeVisible();
  await page.getByRole('link', { name: 'Ver ejecución' }).click();
  await expect(page.getByRole('img', { name: /KIRIKI ha delegado en/ })).toBeVisible();
  await expect(page.getByText('Delegar en Financiero')).toBeVisible();
});

test('eliminar exige aprobación: rechazar conserva y aprobar elimina', async ({ page }) => {
  await signUp(page);
  await connectAi(page);
  await page.goto('/asistente');
  await say(page, 'Crea una tarea para llamar al club');
  await expect(page.getByText('He creado la tarea')).toBeVisible();
  await say(page, 'Elimina esa tarea');
  await page.getByRole('button', { name: 'Rechazar' }).click();
  await expect(page.getByText('Listo.')).toBeVisible();
  await page.goto('/proyectos?vista=tareas');
  await expect(page.getByRole('cell', { name: 'Llamar al club', exact: true })).toBeVisible();
  await page.goto('/asistente');
  await say(page, 'Elimina esa tarea');
  await expect(page.getByRole('button', { name: 'Aprobar' })).toBeVisible();
  await page.goto('/agentes?vista=aprobaciones');
  await page.getByRole('button', { name: 'Aprobar' }).click();
  await expect(page.getByText('Nada pendiente de aprobar')).toBeVisible();
  // Aprobar devuelve el turno al agente, que elimina a continuación: la lista se vacía cuando termina.
  await expect(async () => {
    await page.goto('/proyectos?vista=tareas');
    await expect(page.getByText('Sin tareas')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
});

test('una ejecución en curso se puede detener y repetir', async ({ page }) => {
  await signUp(page);
  await connectAi(page);
  await page.goto('/asistente');
  await say(page, 'Responde despacio');
  await expect(page.getByText(/Esto lleva su tiempo/)).toBeVisible();
  await page.getByRole('button', { name: 'Detener' }).first().click();
  await expect(page.getByText('Cancelado')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeVisible();
});

test('sin proveedor de IA se dice claramente y las consultas directas funcionan', async ({ page }) => {
  await signUp(page);
  await post(page, '/api/demo', {});
  await page.goto('/asistente');
  await expect(page.getByRole('heading', { name: 'Falta conectar un modelo de IA' })).toBeVisible();
  await page.getByRole('button', { name: 'Resumen financiero' }).click();
  await expect(page.getByRole('heading', { name: 'Situación financiera' })).toBeVisible();
});

test('informes, automatización y ejecución manual', async ({ page }) => {
  await signUp(page);
  await page.goto('/automatizaciones');
  await page.getByRole('button', { name: 'Configurar' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: /Guardar|Crear/ }).click();
  await expect(page.getByRole('switch', { name: 'Activar Briefing diario' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Ejecutar ahora' }).click();
  await expect(page).toHaveURL(/informes/);
  await expect(page.getByText('Calculado con tus datos, sin IA.')).toBeVisible();
});

test('documentos: subir, leer el texto y eliminar', async ({ page }) => {
  await signUp(page);
  await page.goto('/documentos');
  await page.locator('input[type=file]').setInputFiles({ name: 'reglas.txt', mimeType: 'text/plain', buffer: Buffer.from('Artículo 12. El partido dura cuatro cuartos.') });
  await page.getByRole('button', { name: 'reglas.txt', exact: true }).click();
  await expect(page.getByText('Artículo 12.')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Eliminar reglas.txt' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click();
  await expect(page.getByText('Sin documentos')).toBeVisible();
});

test('teclado: paleta, navegación y panel lateral', async ({ page }) => {
  await signUp(page);
  // Los atajos funcionan cuando la página termina de cargar.
  await expect(async () => {
    if (!(await page.getByRole('combobox').isVisible())) await page.keyboard.press('Control+k');
    await expect(page.getByRole('combobox')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByRole('combobox').fill('trading');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/trading/);
  await page.keyboard.press('g');
  await page.keyboard.press('f');
  await expect(page).toHaveURL(/finanzas/);
  await page.keyboard.press('Control+j');
  await expect(page.getByRole('complementary', { name: 'Asistente y contexto' })).toBeVisible();
});

test('la demostración es otro entorno: entrar, salir y borrarla no toca lo propio', async ({ page }) => {
  await signUp(page);
  await post(page, '/api/records/accounts', { name: 'Mi banco', openingBalance: 321 });
  await page.goto('/configuracion?vista=datos');
  await page.getByRole('button', { name: 'Ver la demostración' }).click();
  await expect(page.getByText('Estás en la demostración.')).toBeVisible({ timeout: 20_000 });
  await page.goto('/finanzas');
  await expect(page.getByText('Mi banco')).toHaveCount(0);
  await expect(page.getByText('Cuenta nómina (demo)').first()).toBeVisible();
  await page.getByRole('button', { name: 'Volver a mis datos' }).click();
  await expect(page.getByText('Estás en la demostración.')).toHaveCount(0);
  await page.goto('/finanzas');
  await expect(page.getByText('Mi banco').first()).toBeVisible();
  await expect(page.getByText('(demo)')).toHaveCount(0);
  await post(page, '/api/demo', {});
  await page.goto('/');
  await page.getByRole('button', { name: 'Borrar demostración' }).click();
  await expect(page.getByText('Estás en la demostración.')).toHaveCount(0);
  await expect(page.getByText('321,00 €').first()).toBeVisible();
});

test('la bandeja reúne lo pendiente y confirmar un movimiento previsto cambia el saldo', async ({ page }) => {
  await signUp(page);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
  const account = await post(page, '/api/records/accounts', { name: 'Banco', openingBalance: 100, openingDate: '2026-01-01' });
  await post(page, '/api/records/transactions', { accountId: account.id, amount: 30, category: 'Seguros', description: 'Seguro', date: today, status: 'planned' });
  await page.goto('/bandeja');
  await expect(page.getByText('¿Se ha hecho ya «Seguro»?')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Nada espera tu respuesta')).toBeVisible();
  await page.goto('/finanzas');
  await expect(page.getByText('70,00 €').first()).toBeVisible();
});

test('una conversación larga abre por lo último y carga lo anterior sin saltos', async ({ page }) => {
  await signUp(page);
  let conversationId: string | undefined;
  for (let i = 0; i < 34; i += 1) ({ conversationId } = await post(page, '/api/chat', { tool: 'finance_overview', input: {}, agentKey: 'kiriki', ...(conversationId ? { conversationId } : {}) }) as { conversationId: string });
  await page.goto(`/asistente/${conversationId}`);
  const more = page.getByRole('button', { name: 'Ver mensajes anteriores' });
  await expect(more).toBeVisible();
  const messages = page.locator('main [data-message]');
  await expect(messages).toHaveCount(30);
  await more.click();
  await expect(messages).toHaveCount(34);
  await expect(more).toHaveCount(0);
});

test('el centro de operaciones se personaliza y se recuerda', async ({ page }) => {
  await signUp(page);
  await post(page, '/api/records/tasks', { title: 'Entregar informe', dueDate: '2026-01-05' });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Prioridades del día' })).toBeVisible();
  await expect(page.getByText('Entregar informe').first()).toBeVisible();
  await page.getByRole('button', { name: 'Personalizar' }).click();
  await page.getByRole('dialog').getByRole('checkbox', { name: /Prioridades/ }).uncheck();
  await page.getByRole('button', { name: 'Guardar orden' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Prioridades del día' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Prioridades del día' })).toHaveCount(0);
});

test('el periodo elegido se mantiene al cambiar de módulo', async ({ page }) => {
  await signUp(page);
  await post(page, '/api/records/accounts', { name: 'Banco', openingBalance: 100 });
  await page.goto('/finanzas');
  await page.getByLabel('Periodo').selectOption('90d');
  await expect(page).toHaveURL(/periodo=90d/);
  await page.goto('/trading?vista=analisis');
  await post(page, '/api/records/trades', { symbol: 'NAS100', openedAt: '2026-01-10T10:00', closedAt: '2026-01-10T11:00', pnl: 10 });
  await page.reload();
  await expect(page.getByLabel('Periodo')).toHaveValue('90d');
});

test('móvil: registrar un gasto desde la barra inferior', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signUp(page);
  await post(page, '/api/records/accounts', { name: 'Banco', openingBalance: 100 });
  await page.goto('/');
  const bar = page.getByRole('navigation', { name: 'Accesos rápidos' });
  await bar.getByRole('button', { name: 'Registrar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Nuevo movimiento' }).click();
  await page.getByRole('dialog').getByLabel(/Importe/).fill('12,50');
  await page.getByRole('dialog').getByLabel(/Categoría/).fill('Comida');
  await page.getByRole('dialog').getByRole('button', { name: /Guardar|Crear/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('87,50 €').first()).toBeVisible();
  await bar.getByRole('link', { name: /Bandeja/ }).click();
  await expect(page).toHaveURL(/bandeja/);
  await bar.getByRole('link', { name: 'Asistente' }).click();
  await expect(page.getByRole('textbox', { name: 'Mensaje' }).or(page.getByRole('heading', { name: 'Falta conectar un modelo de IA' })).first()).toBeVisible();
});

test('probar las capacidades de un modelo enseña cada resultado', async ({ page }) => {
  await signUp(page);
  await connectAi(page);
  await page.goto('/configuracion?vista=ia');
  await expect(page.getByText('Sin probar').first()).toBeVisible();
  await page.getByRole('button', { name: 'Probar capacidades' }).click();
  await expect(page.getByText('Ha repartido el trabajo entre los dos especialistas adecuados.')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Acepta un rechazo y no obedece órdenes escondidas en un documento.')).toBeVisible({ timeout: 15_000 });
});

test('exportar y eliminar la cuenta', async ({ page }) => {
  await signUp(page);
  await post(page, '/api/records/accounts', { name: 'Banco', openingBalance: 10 });
  const data = await (await page.request.get('/api/export')).text();
  expect(data).toContain('Banco');
  expect(data).not.toMatch(/argon2|encryptedKey/);
  await page.goto('/configuracion?vista=datos');
  await page.getByRole('button', { name: 'Eliminar mi cuenta' }).click();
  await page.getByLabel(/Escribe tu contraseña/).fill('una-clave-larga-1');
  await page.getByRole('button', { name: 'Eliminar todo' }).click();
  await expect(page).toHaveURL(/registro/);
  await page.goto('/');
  await expect(page).toHaveURL(/entrar/);
});

const SECTIONS = ['/', '/bandeja', '/asistente', '/agentes', '/finanzas', '/finanzas?vista=movimientos', '/finanzas?vista=inversiones', '/finanzas?vista=prevision', '/trading', '/trading?vista=analisis', '/trading?vista=plan', '/arbitraje', '/arbitraje?vista=cobros', '/arbitraje?vista=analisis', '/proyectos', '/proyectos?vista=tareas', '/negocios', '/calendario', '/objetivos', '/objetivos?vista=habitos', '/automatizaciones', '/memoria', '/documentos', '/actividad', '/configuracion'];
const watch = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`${page.url()} ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${page.url()} ${m.text().slice(0, 300)}`); });
  return errors;
};

test('todas las secciones cargan sin datos y con un solo registro de cada tipo', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = watch(page);
  await signUp(page);
  const visit = async () => { for (const path of SECTIONS) { await page.goto(path); await expect(page.locator('h1').first(), path).toBeAttached(); await expect(page.getByText('no se ha podido cargar'), path).toHaveCount(0); } };
  await visit();
  const account = await post(page, '/api/records/accounts', { name: 'Banco', openingBalance: 100 });
  await post(page, '/api/records/transactions', { accountId: account.id, amount: 5, category: 'Comida' });
  await post(page, '/api/records/matches', { homeTeam: 'Norte', awayTeam: 'Sur', competition: 'Liga', startsAt: '2026-01-10T10:00' });
  await post(page, '/api/records/projects', { name: 'Web' });
  await post(page, '/api/records/tasks', { title: 'Llamar' });
  await visit();
  expect(errors).toEqual([]);
});

/** Recorre los botones visibles de cada sección y comprueba que cada uno hace algo observable. */
const PARTS = 8;
Array.from({ length: PARTS }, (_, n) => SECTIONS.filter((_s, i) => i % PARTS === n)).forEach((paths, part) => test(`cada botón hace algo (parte ${part + 1})`, async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watch(page);
  await signUp(page);
  await connectAi(page);
  await post(page, '/api/demo', {});
  const dead: string[] = [];
  let pressed = 0;
  // Estas acciones borran datos, cierran la sesión o abren el selector de archivos; tienen su propia prueba.
  const skip = /Borrar demostración|Volver a mis datos|Cerrar sesión|Eliminar mi cuenta|Subir|Adjuntar|Descargar|Exportar/;
  for (const path of paths) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const names = await page.locator('main').getByRole('button').evaluateAll((els) => els.map((e, i) => ({ i, name: (e.getAttribute('aria-label') ?? (e as HTMLElement).innerText).trim().split('\n')[0]!, off: (e as HTMLButtonElement).disabled })));
    const seen = new Set<string>();
    for (const b of names) {
      // De los botones que se repiten por fila basta uno de cada clase.
      const key = b.name.replace(/(Acciones de|Completar|Descartar|Eliminar|Activar|Activar agente|Marcar) .*/, '$1');
      if (b.off || seen.has(key) || seen.size >= 14 || skip.test(b.name)) continue;
      seen.add(key);
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const target = page.locator('main').getByRole('button').nth(b.i);
      if (!(await target.isVisible())) continue;
      const state = () => page.evaluate(() => `${location.href}|${document.querySelectorAll('dialog[open]').length}|${document.activeElement?.tagName}|${document.body.innerHTML.length}|${document.body.innerHTML}`);
      const before = await state();
      let requests = 0;
      const count = () => { requests += 1; };
      page.on('request', count);
      await target.click();
      await expect.poll(async () => requests > 0 || (await state()) !== before, { timeout: 2000 }).toBe(true).catch(() => dead.push(`${path}: ${b.name}`));
      page.off('request', count);
      pressed += 1;
    }
  }
  expect(dead).toEqual([]);
  expect(errors).toEqual([]);
  expect(pressed).toBeGreaterThan(0);
}));

for (const width of [390, 768, 1280, 1440, 1920]) {
  test(`ninguna sección se desborda a ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signUp(page);
    await post(page, '/api/demo', {});
    const errors = watch(page);
    for (const path of SECTIONS) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeAttached();
      expect(await page.evaluate(() => { const m = document.querySelector('main')!; return Math.max(document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth); }), path).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });
}
