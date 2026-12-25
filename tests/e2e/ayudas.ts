import { expect, type Page } from '@playwright/test';

let n = 0;
export const PASSWORD = 'una-clave-larga-1';
/** Cada prueba usa su propia cuenta: así comprueban también la separación de datos. Devuelve el correo. */
export async function signUp(page: Page): Promise<string> {
  const email = `p${Date.now()}-${process.pid}-${(n += 1)}@example.com`;
  await page.goto('/registro');
  await page.getByLabel('Nombre').fill('Prueba');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('heading', { name: /empecemos por tus datos/ })).toBeVisible();
  return email;
}
export const post = async (page: Page, path: string, data: unknown) => {
  const r = await page.request.post(path, { data, headers: { origin: 'http://localhost:3100' } });
  expect(r.ok(), `${path}: ${await r.text()}`).toBe(true);
  return (await r.json()) as Record<string, string>;
};
export const connectAi = (page: Page) => post(page, '/api/providers', { kind: 'openai_compatible', label: 'IA de prueba', baseUrl: 'http://127.0.0.1:4010/v1', model: 'modelo-de-prueba', isDefault: true });
/** Errores de la página. El pulso que falla sin conexión es lo esperado en las pruebas de corte. */
export const watch = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`${page.url()} ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${page.url()} ${m.text().slice(0, 300)}`); });
  return errors;
};
