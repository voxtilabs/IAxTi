import { expect, test } from '@playwright/test';
import { comoAdmin } from './como-admin';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * La navegación dice la verdad (#1324, fase 2 de #1322).
 *
 * Comprueba el orden de Trabajo diario y Gestión y las pestañas del
 * Asistente. Captura la barra en día y noche.
 *
 * Se entra como ADMIN del negocio de tablas: es el que tiene MÁS entradas
 * (#1142) y el único que ve las tres pantallas de la sección Asistente —
 * Conocimiento y Automatizaciones piden `knowledge.manage` y
 * `automations.manage`, que un SUPERVISOR no tiene. Con menos entradas las
 * pestañas de la sección no se dibujan (es una, no dos) y la captura no
 * mostraría lo que el issue vino a arreglar.
 */
interface Auth {
  accessToken: string;
  userId: string;
  tenantId: string;
  /** El negocio donde la usuaria es ADMIN: el que tiene MÁS entradas (#1142). */
  tableTenantId: string;
}

const auth: Auth = JSON.parse(readFileSync(join(__dirname, '.auth.json'), 'utf8'));
const GRUPOS = ['Trabajo diario', 'Gestión'];

async function gruposDeLaBarra(page: import('@playwright/test').Page): Promise<string[]> {
  return page.locator('[data-sidebar="group-label"]').evaluateAll((nodos) =>
    nodos.map((n) => (n.textContent ?? '').trim()),
  );
}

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
    ([clave, valor]) => {
      localStorage.setItem(clave, valor);
    },
    ['sb-127-auth-token', JSON.stringify(sesion)] as const,
  );
  await comoAdmin(page, auth);
});

test.describe('la barra lateral a 1440 px', () => {
  for (const modo of ['dia', 'noche'] as const) {
    for (const [nombre, ruta] of [
      ['bandeja', '/bandeja'],
      ['asistente', '/ajustes/ia'],
    ] as const) {
      test(`en ${ruta}, modo ${modo}: el orden y el acceso a Tus asistentes desde Perfil`, async ({ page }, info) => {
        // La clave es `pulso-mode` y la lee el script inline del <head> ANTES
        // del primer render: poner el atributo a mano no basta, el script se
        // ejecuta después y lo pisa.
        await page.addInitScript((m) => localStorage.setItem('pulso-mode', m), modo);
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(ruta);
        await expect(page.locator('html')).toHaveAttribute('data-mode', modo);
        const panel = page.locator('[data-sidebar="sidebar"]');
        if (ruta === '/bandeja') await panel.locator('[data-sidebar="trigger"]').click();

        const grupos = await gruposDeLaBarra(page);
        expect(grupos).toEqual(GRUPOS);

        const barra = page.getByRole('navigation', { name: 'Navegación principal' });
        await expect(barra.getByRole('list', { name: 'Gestión' }).getByRole('link')).toHaveText([
          'Contactos', 'Reportes', 'Integraciones',
        ]);
        await expect(barra.getByRole('link', { name: 'Tus asistentes', exact: true })).toHaveCount(0);
        await expect(barra.getByRole('link', { name: 'IAxTi', exact: true })).toHaveCount(0);
        const accesos = panel.locator('.iaxti-nav-acciones').getByRole('button');
        await expect(accesos.nth(0)).toHaveAccessibleName('Buscar o ir a');
        await expect(accesos.nth(1)).toHaveAccessibleName('Pedirle algo a IAxTi');

        await page.screenshot({ path: info.outputPath(`barra-${nombre}-${modo}.png`) });
        await panel.getByRole('button', { name: 'Perfil', exact: true }).click();
        await page.getByRole('menuitem', { name: 'Tus asistentes', exact: true }).click();
        await expect(page).toHaveURL(/\/ajustes\/asistentes$/);
      });
    }
  }

  for (const modo of ['dia', 'noche'] as const) {
    test(`las pestañas de la sección Asistente, en /ajustes/ia, modo ${modo}`, async ({ page }, info) => {
      await page.addInitScript((m) => localStorage.setItem('pulso-mode', m), modo);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/ajustes/ia');
      await page.waitForLoadState('networkidle');
      // Las tres pantallas de la sección comparten pestañas (#387), y la del
      // chat las muestra también: es lo que hace que buscar «dónde configuro
      // la IA» tenga UNA respuesta (#1324).
      const pestañas = page.getByRole('navigation', { name: 'Ajustes de Asistente' });
      await expect(pestañas).toBeVisible();
      await expect(
        pestañas.getByRole('link', { name: 'IAxTi', exact: true }),
      ).toBeVisible();
      // El negocio de tablas no tiene el plan de Conocimiento ni el de
      // Automatizaciones, así que las pestañas salen con candado — el nombre
      // accesible pasa a ser «… incluido en un plan superior» (SPEC §6: el
      // candado no esconde, avisa). El patrón deja pasar las dos versiones
      // para que esta prueba no dependa del plan del tenant de ensayo.
      await expect(pestañas.getByRole('link', { name: /^Conocimiento\b/ })).toBeVisible();
      await expect(
        pestañas.getByRole('link', { name: /^Automatizaciones\b/ }),
      ).toBeVisible();
      // El gestor tiene un acceso en Perfil y una pantalla propia.
      await expect(pestañas.getByRole('link', { name: /^Tus asistentes\b/ })).toHaveCount(0);
      await page.screenshot({ path: info.outputPath(`pestanas-asistente-${modo}.png`) });
    });
  }
});

test.describe('la barra lateral a 360 px', () => {
  for (const modo of ['dia', 'noche'] as const) {
    test(`abierta como hoja, modo ${modo}`, async ({ page }, info) => {
      await page.addInitScript((m) => localStorage.setItem('pulso-mode', m), modo);
      await page.setViewportSize({ width: 360, height: 780 });
      await page.goto('/bandeja');
      // En celular la barra está fuera de pantalla: sin el botón que la abre
      // no hay forma de llegar al menú. El `.first()` porque el rótulo del
      // disparador puede venir en más de un control del encabezado.
      const abrir = page.getByRole('button', { name: /menú/i }).first();
      await expect(abrir).toBeVisible();
      await abrir.click();
      await expect(page.getByRole('button', { name: 'Perfil', exact: true })).toBeVisible();

      const grupos = await gruposDeLaBarra(page);
      expect(grupos).toEqual(GRUPOS);
      const barra = page.getByRole('navigation', { name: 'Navegación principal' });
      await expect(barra.getByRole('link', { name: 'Tus asistentes', exact: true })).toHaveCount(0);
      await expect(barra.getByRole('link', { name: 'IAxTi', exact: true })).toHaveCount(0);

      await page.screenshot({ path: info.outputPath(`barra-celular-${modo}.png`) });
      await page.getByRole('button', { name: 'Perfil', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Tus asistentes', exact: true }).click();
      await expect(page).toHaveURL(/\/ajustes\/asistentes$/);
      await expect(page.getByRole('dialog', { name: 'Menú principal' })).toHaveCount(0);
    });
  }
});
