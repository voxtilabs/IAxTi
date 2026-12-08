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

  test('la barra muestra cuándo desborda en un negocio con más entradas', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 530 });
    await comoAdmin(page, auth);
    await page.goto('/ajustes/bandeja');
    await expect(barra(page).getByRole('list', { name: 'Ajustes', exact: true })).toBeVisible();

    const medicion = await barra(page).evaluate((contenedor) => {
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

  test('el rail conserva su estado al navegar y al volver y ofrece el tema', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const panel = page.locator('[data-sidebar="sidebar"]');
    const boton = panel.locator('[data-sidebar="trigger"]');
    await expect(boton).toHaveAttribute('aria-expanded', 'true');
    await boton.click();
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
    const modo = await page.locator('html').getAttribute('data-mode');
    await panel.getByRole('button', { name: 'Cambiar entre modo día y modo noche' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', modo === 'dia' ? 'noche' : 'dia');

    await barra(page).getByRole('link', { name: 'Contactos', exact: true }).click();
    await expect(page).toHaveURL(/\/contactos$/);
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
  });

  test('en celular se elige negocio y el menú recupera el foco tras cerrar Configuración', async ({ page }, info) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/');
    await expect(page.getByRole('combobox', { name: 'Negocio', exact: true })).toBeVisible();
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
