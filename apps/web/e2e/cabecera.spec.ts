import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { comoAdmin } from './como-admin';

const auth = JSON.parse(readFileSync(join(__dirname, '.auth.json'), 'utf8'));

test.beforeEach(async ({ page }) => {
  await page.addInitScript((auth) => {
    if (!localStorage.getItem('pulso-mode')) localStorage.setItem('pulso-mode', 'noche');
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      access_token: auth.accessToken, token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'e2e',
      user: { id: auth.userId, aud: 'authenticated', email: 'cabecera@e2e.cl' },
    }));
  }, auth);
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

function controles(page: Page) {
  const grupo = page.getByRole('group', { name: 'Avisos y tema', exact: true });
  return {
    marca: page.getByRole('link', { name: 'IAxTi, inicio', exact: true }),
    avisos: grupo.getByRole('button', { name: /^Avisos/ }),
    modo: grupo.getByRole('button', { name: 'Cambiar entre modo día y modo noche', exact: true }),
  };
}

async function contiguos(elementos: Locator[], eje: 'x' | 'y') {
  for (const elemento of elementos) await expect(elemento).toBeInViewport({ ratio: 0.99 });
  const rectangulos = await Promise.all(elementos.map(async (elemento) => (await elemento.boundingBox())!));
  const cruce = eje === 'x' ? 'y' : 'x';
  const largo = eje === 'x' ? 'width' : 'height';
  const ancho = eje === 'x' ? 'height' : 'width';
  const centros = rectangulos.map((rect) => rect[cruce] + rect[ancho] / 2);
  expect(Math.max(...centros) - Math.min(...centros)).toBeLessThanOrEqual(2);
  for (let i = 1; i < rectangulos.length; i++) {
    const anterior = rectangulos[i - 1];
    const distancia = rectangulos[i][eje] - (anterior[eje] + anterior[largo]);
    expect(distancia).toBeGreaterThanOrEqual(0);
    expect(distancia).toBeLessThanOrEqual(10);
  }
}

async function marcaYAccionesDeLaBarra(page: Page, interruptor: Locator) {
  const { marca, avisos, modo } = controles(page);
  await expect(marca).toBeVisible();
  await contiguos([avisos, modo, interruptor], 'x');
  const [logo, campana, sol, plegar] = await Promise.all(
    [marca, avisos, modo, interruptor].map(async (elemento) => (await elemento.boundingBox())!),
  );
  expect(campana.x - logo.x - logo.width).toBeGreaterThanOrEqual(12);
  expect(Math.abs((sol.x - campana.x) - (plegar.x - sol.x))).toBeLessThanOrEqual(1);
}

test('la barra ampliada alinea avisos, tema y expansor a la derecha, y la plegada agrupa buscar y avisos', async ({ page }) => {
  await page.setViewportSize({ width: 1064, height: 726 });
  await page.goto('/');
  const { marca, avisos, modo } = controles(page);
  const interruptor = page.getByRole('button', { name: 'Mostrar u ocultar el menú' });
  await marcaYAccionesDeLaBarra(page, interruptor);
  await marca.press('Tab');
  await expect(avisos).toBeFocused();
  await avisos.press('Tab');
  await expect(modo).toBeFocused();
  await modo.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dia');
  await expect(avisos).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  await expect(modo).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');

  const buscar = page.getByRole('button', { name: 'Buscar o ir a…' });
  const avisosPlegados = page.getByRole('button', { name: /^Avisos/ });
  const asistente = page.getByRole('button', { name: 'Pedirle algo a IAxTi' });
  await interruptor.press('Enter');
  await expect(interruptor).toBeFocused();
  await expect(interruptor).toHaveAttribute('aria-expanded', 'false');
  await expect(marca).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cambiar entre modo día y modo noche' })).toHaveCount(0);
  await contiguos([interruptor, buscar, avisosPlegados], 'y');
  await interruptor.press('Tab');
  await expect(buscar).toBeFocused();
  await buscar.press('Tab');
  await expect(avisosPlegados).toBeFocused();
  await avisosPlegados.press('Tab');
  await expect(asistente).toBeFocused();

  await interruptor.press('Enter');
  await expect(interruptor).toBeFocused();
  await expect(interruptor).toHaveAttribute('aria-expanded', 'true');
  await marcaYAccionesDeLaBarra(page, interruptor);
});

test('Avisos y tema quedan junto a IAxTi en la cabecera móvil y a la derecha dentro del menú', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  const { marca, avisos, modo } = controles(page);
  await contiguos([marca, avisos, modo], 'x');
  const abrir = page.locator('.iaxti-cabecera-movil').getByRole('button', { name: 'Mostrar u ocultar el menú' });
  await abrir.click();
  const menuLateral = page.getByRole('dialog', { name: 'Menú principal' });
  await expect(menuLateral).toBeVisible();
  await marcaYAccionesDeLaBarra(page, menuLateral.getByRole('button', { name: 'Mostrar u ocultar el menú' }));
  await avisos.press('Enter');
  const lista = page.getByRole('region', { name: 'Lista de avisos' });
  await expect(lista).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lista).toBeHidden();
  await expect(avisos).toBeFocused();
  await expect(menuLateral).toBeVisible();
  await modo.click();
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dia');
  await page.keyboard.press('Escape');
  await expect(menuLateral).toBeHidden();
  await expect(abrir).toBeFocused();
  await contiguos([marca, avisos, modo], 'x');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('menú móvil de Ajustes muestra el destino activo después de abrirse', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await comoAdmin(page, auth);
  await page.goto('/ajustes/webhooks');
  const abrir = page.locator('.iaxti-cabecera-movil').getByRole('button', { name: 'Mostrar u ocultar el menú' });
  await abrir.press('Enter');
  const menu = page.getByRole('dialog', { name: 'Menú principal' });
  const activo = menu.getByRole('link', { name: 'Integraciones', exact: true });
  await expect(activo).toHaveAttribute('aria-current', 'location');
  await expect.poll(() => activo.evaluate((enlace) => {
    const lista = enlace.closest('[data-sidebar="content"]')?.getBoundingClientRect();
    const area = enlace.getBoundingClientRect();
    return Boolean(lista && area.top >= lista.top - 1 && area.bottom <= lista.bottom + 1);
  })).toBe(true);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(abrir).toBeFocused();
});
