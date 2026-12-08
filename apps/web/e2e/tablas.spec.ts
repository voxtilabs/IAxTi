import { expect, test } from '@playwright/test';
import { elegirPorValor } from './select';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const auth = JSON.parse(readFileSync(join(__dirname, '.auth.json'), 'utf8'));
test.beforeEach(async ({ page }) => {
  await page.addInitScript((auth) => {
    localStorage.setItem('iaxti-tenant', auth.tableTenantId);
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      access_token: auth.accessToken, token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'e2e',
      user: { id: auth.userId, aud: 'authenticated', email: 'tablas@e2e.cl' },
    }));
  }, auth);
});

test('contactos: ordena en el servidor, pagina sin repetir y filtra desde cualquier página', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/v1/contacts?')) urls.push(r.url()); });
  await page.goto('/contactos');
  const table = page.getByRole('table', { name: 'Contactos', exact: true });
  await expect(table.getByRole('row')).toHaveCount(26);
  await table.getByRole('button', { name: 'Contacto', exact: true }).click();
  await expect(table.getByRole('row').nth(1)).toContainText('Persona 01');
  await expect.poll(() => urls.at(-1)).toContain('sort=name&order=asc');
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect(table.getByRole('row')).toHaveCount(6);
  await expect(table.getByRole('row').nth(1)).toContainText('Persona 26');
  expect(urls.at(-1)).toContain('cursor=');
  await page.getByRole('searchbox', { name: 'Buscar contactos' }).fill('Persona 02');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table.getByRole('row').nth(1)).toContainText('Persona 02');
  expect(urls.at(-1)).not.toContain('cursor=');
});

test('contactos en móvil muestra el origen en la ficha y conserva la selección de página', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/contactos');
  const table = page.getByRole('table', { name: 'Contactos', exact: true });
  const fila = table.getByRole('row').nth(1);
  const ficha = fila.getByRole('link');
  await expect(ficha).toContainText(/Persona \d{2}/);
  await expect(ficha).toContainText(/\+56972\d{6}/);
  await expect(ficha.getByText('Agregado manualmente', { exact: true })).toBeVisible();
  await expect(table.getByRole('columnheader')).toHaveCount(2);
  await fila.getByRole('checkbox').check();
  await expect(page.getByText('1 seleccionados en esta página', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const ruta = await ficha.getAttribute('href');
  await ficha.click();
  await expect(page).toHaveURL(new RegExp(`${ruta}$`));
});

test('la selección permite agregar una etiqueta por la API, sin borrar ni reemplazar', async ({ page, request }) => {
  await page.goto('/contactos');
  const table = page.getByRole('table', { name: 'Contactos', exact: true });
  await expect(table.getByRole('row')).toHaveCount(26);
  const id = (await table.getByRole('row').nth(1).getByRole('link').getAttribute('href'))!.split('/').at(-1)!;
  const methods: string[] = [];
  page.on('request', (r) => methods.push(r.method()));
  await page.getByRole('checkbox', { name: 'Seleccionar fila 1', exact: true }).check();
  await elegirPorValor(page, { nombre: 'Agregar etiqueta' }, auth.tableTagId);
  await page.getByRole('button', { name: 'Agregar etiqueta', exact: true }).click();
  await expect(page.locator('[data-sonner-toast]')).toContainText('Etiqueta agregada a');
  const tags = await request.get(`http://127.0.0.1:4010/v1/tags/contacto/${id}`, { headers: { Authorization: `Bearer ${auth.accessToken}`, 'X-Tenant-Id': auth.tableTenantId } });
  expect((await tags.json()).some((t: { id: string }) => t.id === auth.tableTagId)).toBe(true);
  expect(methods).not.toContain('DELETE');
});

test('oportunidades conserva el kanban y ordena/filtra la vista de lista por API', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/oportunidades');
  await expect(page.getByRole('tab', { name: 'Tablero' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Lista', exact: true }).click();
  const table = page.getByRole('table', { name: 'Oportunidades', exact: true });
  await expect(table.getByRole('row')).toHaveCount(26);
  const order = table.getByRole('button', { name: /Monto CLP/ });
  await order.click();
  await expect(table.getByRole('row').nth(1)).toContainText('Venta 30');
  await order.click();
  await expect(table.getByRole('row').nth(1)).toContainText('Venta 01');
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect(table.getByRole('row')).toHaveCount(6);
  await page.getByLabel('Valor desde (CLP)').fill('29000');
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(table.getByRole('row').nth(1)).toContainText('Venta 29');
});

test('Empresas abre y cierra los contactos del detalle que devuelve la API', async ({ page }) => {
  await page.setViewportSize({ width: 1064, height: 726 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const empresa = {
    id: '00000000-0000-4000-8000-000000000180',
    name: 'Abastecimiento Cordillera y Servicios Industriales SpA',
    rut: '76.086.428-5',
    archivedAt: null,
    custom: {},
    createdAt: '2026-10-01T12:00:00.000Z',
    updatedAt: '2026-10-01T12:00:00.000Z',
  };
  const contacto = { id: '00000000-0000-4000-8000-000000000181', name: 'Contacto de la empresa', phone: '+56999000181' };
  const errores: string[] = [];
  page.on('pageerror', (error) => errores.push(error.message));
  await page.route(/\/v1\/empresas(?:[/?]|$)/, async (route) => {
    const peticion = route.request();
    if (peticion.method() !== 'GET') {
      await route.abort();
      return;
    }
    const { pathname } = new URL(peticion.url());
    const json = pathname.endsWith(empresa.id) ? { ...empresa, contactos: [contacto] } : [empresa];
    await route.fulfill({ json });
  });

  await page.goto('/empresas');
  const fila = page.getByRole('button', { name: /Abastecimiento Cordillera/ });
  const fichaContacto = page.getByRole('link', { name: contacto.name });
  const editar = page.getByRole('button', { name: 'Editar', exact: true });
  const archivar = page.getByRole('button', { name: 'Archivar', exact: true });
  await expect(editar).toBeVisible();
  await expect(archivar).toBeVisible();
  expect(Math.abs((await editar.boundingBox())!.y - (await archivar.boundingBox())!.y)).toBeLessThan(1);
  await fila.click();
  await expect(fila).toHaveAttribute('aria-expanded', 'true');
  await expect(fichaContacto).toHaveAttribute('href', `/contactos/${contacto.id}`);
  await expect(page.getByRole('heading', { name: 'Empresas', exact: true })).toBeVisible();
  await fila.click();
  await expect(fichaContacto).toBeHidden();
  await editar.click();
  await expect(page.getByRole('textbox', { name: 'Nombre', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Dejar como estaba', exact: true }).click();
  await expect(editar).toBeFocused();

  await page.setViewportSize({ width: 360, height: 640 });
  await fila.click();
  await expect(fichaContacto).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errores).toEqual([]);
});

for (const modo of ['dia', 'noche']) {
  test(`tablas a 360 px en ${modo}: columnas móviles y foco visible`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 900 });
    await page.goto('/contactos');
    const table = page.getByRole('table', { name: 'Contactos', exact: true });
    await expect(table.getByRole('row')).toHaveCount(26);
    await page.evaluate((modo) => document.documentElement.setAttribute('data-mode', modo), modo);
    await expect(table.getByRole('columnheader')).toHaveCount(2);
    await page.keyboard.press('Tab');
    const header = table.getByRole('button', { name: 'Contacto', exact: true });
    await header.focus();
    expect(await header.evaluate((el) => getComputedStyle(el).outlineWidth)).toBe('2px');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const folder = join(__dirname, '../../../docs/evidencias/299');
    mkdirSync(folder, { recursive: true });
    await page.screenshot({ path: join(folder, `contactos-${modo}-360.png`), fullPage: true });
    await page.goto('/oportunidades');
    await page.getByRole('tab', { name: 'Lista', exact: true }).click();
    await expect(page.getByRole('table').getByRole('row')).toHaveCount(26);
    await page.evaluate((modo) => document.documentElement.setAttribute('data-mode', modo), modo);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: join(folder, `oportunidades-${modo}-360.png`), fullPage: true });
  });
}
