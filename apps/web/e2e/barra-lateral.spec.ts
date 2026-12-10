import { test, expect, type Page } from '@playwright/test';
import { comoAdmin } from './como-admin';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Auth {
  accessToken: string;
  userId: string;
  tenantId: string;
  tableTenantId: string;
}

const auth: Auth = JSON.parse(readFileSync(join(__dirname, '.auth.json'), 'utf8'));

test.beforeEach(async ({ page }) => {
  const sesion = {
    access_token: auth.accessToken,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: 'e2e',
    user: { id: auth.userId, aud: 'authenticated', email: 'supervisora@e2e.cl' },
  };
  await page.addInitScript(
    ([clave, valor, tenant]) => {
      localStorage.setItem(clave, valor);
      localStorage.setItem('iaxti-tenant', tenant);
    },
    ['sb-127-auth-token', JSON.stringify(sesion), auth.tenantId] as const,
  );
});

function barra(page: Page) {
  return page.getByRole('navigation', { name: 'Navegación principal' });
}

test.describe('la barra lateral del negocio', () => {
  test('Inicio abre la barra y el perfil lleva a Configuración', async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'IAxTi, inicio', exact: true })).toBeVisible();
    const destinos = barra(page);
    await expect(destinos.getByRole('link').first()).toHaveAccessibleName('Inicio');
    await expect(destinos.getByRole('link', { name: 'Bandeja', exact: true })).toBeVisible();
    expect(await destinos.getByRole('link').count()).toBeGreaterThan(3);
    await page.screenshot({ path: info.outputPath('barra-escritorio.png') });

    const perfil = page.getByRole('button', { name: 'Perfil', exact: true });
    await perfil.click();
    await page.getByRole('menuitem', { name: 'Configuración', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Configuración', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(perfil).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
  });

  test('Configurar avisos cierra su menú y devuelve el foco a la campana', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route('**/v1/arranque', async (ruta) => {
      const respuesta = await ruta.fetch();
      const datos = await respuesta.json();
      datos.avisos = { estado: 'ok', dato: { items: [], unread: 0 } };
      await ruta.fulfill({ response: respuesta, json: datos });
    });
    await page.goto('/contactos');
    const avisos = page.locator('[data-sidebar="sidebar"]').getByRole('button', { name: 'Avisos', exact: true, includeHidden: true });
    await avisos.click();
    const lista = page.getByRole('region', { name: 'Lista de avisos', exact: true });
    await lista.getByRole('link', { name: 'Configurar avisos', exact: true }).click();
    const ajustes = page.getByRole('dialog', { name: 'Configuración', exact: true });
    await expect(ajustes.getByRole('heading', { name: 'Qué avisos recibes', exact: true })).toBeVisible();
    await expect(avisos).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Escape');
    await expect(avisos).toBeFocused();
    await expect(lista).toHaveCount(0);
    await expect(page).toHaveURL('/contactos');
  });

  test('Gestión abre Integraciones sobre Contactos y desde allí se puede ir a Agenda', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/contactos');
    const contactos = page.getByRole('heading', { name: 'Contactos', exact: true, includeHidden: true });
    const integraciones = barra(page).getByRole('list', { name: 'Gestión', exact: true })
      .getByRole('link', { name: 'Integraciones', exact: true });
    const ajustes = page.getByRole('dialog', { name: 'Configuración', exact: true });
    const centro = ajustes.getByRole('region', { name: 'Centro de integraciones', exact: true });

    await expect(contactos).toBeVisible();
    await expect(integraciones).toHaveAttribute('href', '/ajustes/integraciones');
    await integraciones.click();
    await expect(centro).toBeVisible();
    await expect(contactos).toBeVisible();
    await expect(page).toHaveURL('/contactos');

    await page.keyboard.press('Escape');
    await expect(ajustes).toHaveCount(0);
    await expect(integraciones).toBeFocused();
    await expect(page).toHaveURL('/contactos');

    await integraciones.click();
    const cargaAgenda = page.waitForResponse((respuesta) => new URL(respuesta.url()).pathname === '/v1/agenda');
    await centro.getByRole('link', { name: 'Abrir Agenda: Google Calendar', exact: true }).click();
    await expect(page).toHaveURL('/agenda');
    await expect(page.getByRole('heading', { name: 'Agenda', exact: true })).toBeVisible();
    await expect(ajustes).toHaveCount(0);
    await cargaAgenda;

    let lecturasRepetidas = 0;
    page.on('request', (peticion) => {
      if (new URL(peticion.url()).pathname === '/v1/agenda') lecturasRepetidas++;
    });
    await integraciones.click();
    await centro.getByRole('link', { name: 'Abrir Agenda: Google Calendar', exact: true }).click();
    await expect(ajustes).toHaveCount(0);
    await expect(integraciones).toBeFocused();
    await expect(page).toHaveURL('/agenda');
    expect(lecturasRepetidas).toBe(0);
  });

  test('el acceso directo a Integraciones abre Configuración y vuelve a Inicio al cerrar', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/ajustes/integraciones');
    const ajustes = page.getByRole('dialog', { name: 'Configuración', exact: true });
    const buscador = { name: 'Buscar integraciones y herramientas', exact: true };
    await expect(ajustes.getByRole('searchbox', buscador)).toBeVisible();
    await expect(page.getByRole('searchbox', { ...buscador, includeHidden: true })).toHaveCount(1);
    await expect(page).toHaveURL('/ajustes/integraciones');

    await ajustes.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await expect(page).toHaveURL('/');
    await expect(ajustes).toHaveCount(0);
    await expect(barra(page).getByRole('link', { name: 'Inicio', exact: true })).toHaveAttribute('aria-current', 'page');
  });

  test('la barra muestra cuándo desborda en un negocio con más entradas', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 530 });
    await comoAdmin(page, auth);
    await page.goto('/ajustes/bandeja');
    const navegacion = page.locator('[role="navigation"][aria-label="Navegación principal"]');
    await expect(navegacion.locator('ul[aria-label="Configuración"]')).toBeVisible();

    const medicion = await navegacion.evaluate((contenedor) => {
      const ultimo = contenedor.lastElementChild!;
      return {
        entradas: contenedor.querySelectorAll('[data-sidebar="menu-button"]').length,
        desborda: contenedor.scrollHeight > contenedor.clientHeight + 1,
        marcada: contenedor.dataset.desborda === 'true',
        atenuada: getComputedStyle(contenedor).maskImage !== 'none',
        holgura: Math.round(contenedor.getBoundingClientRect().bottom - ultimo.getBoundingClientRect().bottom),
      };
    });

    expect(medicion.entradas).toBeGreaterThanOrEqual(12);
    expect(medicion.marcada).toBe(medicion.desborda);
    if (medicion.desborda) expect(medicion.atenuada).toBe(true);
    else expect(medicion.holgura).toBeGreaterThanOrEqual(0);
  });

  test('la barra no muestra desborde cuando cabe', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1400 });
    await page.goto('/');
    await expect(barra(page).getByRole('link', { name: 'Bandeja', exact: true })).toBeVisible();
    const medicion = await barra(page).evaluate((contenedor) => ({
      desborda: contenedor.scrollHeight > contenedor.clientHeight + 1,
      marcada: contenedor.dataset.desborda === 'true',
    }));
    expect(medicion).toEqual({ desborda: false, marcada: false });
  });

  test('el tema está en la cabecera y el rail conserva su estado al navegar', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const panel = page.locator('[data-sidebar="sidebar"]');
    const boton = panel.locator('[data-sidebar="trigger"]');
    await expect(boton).toHaveAttribute('aria-expanded', 'true');
    const grupo = panel.getByRole('group', { name: 'Avisos y tema' });
    const avisos = grupo.getByRole('button', { name: /^Avisos/ });
    const tema = grupo.getByRole('button', { name: 'Cambiar entre modo día y modo noche' });
    for (const acceso of [avisos, tema, boton]) {
      await expect(acceso).toHaveCSS('width', '32px');
      await expect(acceso).toHaveCSS('height', '32px');
      await expect(acceso.locator('svg')).toHaveCSS('width', '18px');
      await expect(acceso).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
    }
    await avisos.click();
    const notificaciones = page.getByRole('menu').filter({ has: page.getByRole('region', { name: 'Lista de avisos' }) });
    await expect(notificaciones).toHaveAttribute('data-side', 'right');
    await page.keyboard.press('Escape');
    await expect(avisos).toBeFocused();

    const modo = await page.locator('html').getAttribute('data-mode');
    await tema.click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', modo === 'dia' ? 'noche' : 'dia');

    await boton.click();
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
    await expect(tema).toHaveCount(0);
    await expect(panel.getByRole('link', { name: 'IAxTi, inicio', exact: true })).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Buscar o ir a', exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: /^Avisos/ })).toBeVisible();

    await barra(page).getByRole('link', { name: 'Contactos', exact: true }).click();
    await expect(page).toHaveURL(/\/contactos$/);
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
  });

  test('Bandeja guarda su preferencia de ancho por separado', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const boton = page.locator('[data-sidebar="sidebar"] [data-sidebar="trigger"]');
    const bandeja = barra(page).getByRole('link', { name: 'Bandeja', exact: true });
    const contactos = barra(page).getByRole('link', { name: 'Contactos', exact: true });
    await expect(boton).toHaveAttribute('aria-expanded', 'true');
    await bandeja.click();
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
    await contactos.click();
    await expect(boton).toHaveAttribute('aria-expanded', 'true');

    await bandeja.click();
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
    await boton.click();
    await expect(boton).toHaveAttribute('aria-expanded', 'true');
    await contactos.click();
    await boton.click();
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
    await bandeja.click();
    await expect(boton).toHaveAttribute('aria-expanded', 'true');
  });

  test('en celular se elige negocio y el menú recupera el foco tras cerrar Configuración', async ({ page }, info) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/');
    await expect(page.getByRole('combobox', { name: 'Negocio', exact: true })).toBeVisible();
    await expect(page.locator('.iaxti-cabecera-movil').getByRole('link', { name: 'IAxTi, inicio', exact: true })).toBeVisible();
    const abrir = page.locator('.iaxti-cabecera-movil').getByRole('button', { name: 'Mostrar u ocultar el menú' });
    await abrir.click();
    const menu = page.getByRole('dialog', { name: 'Menú principal', exact: true });
    await expect(menu.getByRole('link', { name: 'Bandeja', exact: true })).toBeVisible();
    expect(await barra(page).getByRole('link').count()).toBeGreaterThan(3);
    await page.screenshot({ path: info.outputPath('barra-celular.png') });

    await menu.getByRole('button', { name: 'Perfil', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Configuración', exact: true }).click();
    const ajustes = page.getByRole('dialog', { name: 'Configuración', exact: true });
    await expect(ajustes.getByRole('button', { name: 'Cerrar', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(ajustes).toHaveCount(0);
    await expect(abrir).toBeFocused();
  });
});
