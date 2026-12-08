import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Auth {
  accessToken: string;
  userId: string;
  tenantId: string;
}

const auth: Auth = JSON.parse(readFileSync(join(__dirname, '.auth.json'), 'utf8'));

// La sesión se inyecta como la guardaría supabase-js, igual que el resto de la
// suite: el token lo firmó run-e2e.mjs y la API lo verifica contra el JWKS local.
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

/**
 * «No veo los botones en la izquierda.»
 *
 * La barra lateral se arma con lo que devuelve `GET /me/modules`, así que
 * puede quedar vacía sin que nada falle: la pantalla carga, el encabezado está,
 * y donde iba el menú no hay nada. Toda la suite corre en viewport de celular
 * (es el criterio de salida de la Fase 2), y en celular la barra de shadcn es un
 * panel que sale de costado — o sea que el caso de escritorio, que es donde se
 * mira el menú, no lo estaba viendo NADIE.
 *
 * Esta prueba mira las dos anchuras y cuenta destinos de verdad.
 */
async function destinos(page: import('@playwright/test').Page): Promise<string[]> {
  /**
   * Una sola pasada por el DOM, y no `count()` y después leer uno por uno.
   *
   * La versión anterior hacía N+1 viajes al navegador: contaba, y después
   * pedía el texto de cada índice. Si la barra se vuelve a dibujar entre el
   * conteo y la lectura —y se vuelve a dibujar, el armazón reacciona al
   * negocio— el índice que ya se tenía apunta a un nodo que quedó desprendido,
   * Playwright se queda esperándolo y la prueba muere en el timeout de 60 s.
   *
   * Lo vi en #789: la prueba pasó 1 de 3 corridas y el rojo decía «waiting for
   * locator(...).nth(11)» sobre una barra que tiene 11 destinos. No era la
   * barra, era la forma de leerla — y el síntoma apuntaba al menú, que es lo
   * caro de un rojo así.
   *
   * `evaluateAll` resuelve el locator y lee los textos en el mismo instante,
   * así que lo que vuelve es una foto coherente.
   */
  const items = await page
    .locator('[data-sidebar="menu-button"]')
    .evaluateAll((nodos) => nodos.map((n) => (n.textContent ?? '').trim()));
  return items.filter((t) => t !== '');
}

test.describe('la barra lateral tiene destinos', () => {
  test('en escritorio', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    // El encabezado de la barra existe siempre; lo que se vacía es el contenido.
    await expect(page.getByRole('link', { name: 'IAxTi, inicio' })).toBeVisible();

    const items = await destinos(page);
    console.log(`escritorio · destinos en la barra (${items.length}):`, JSON.stringify(items));
    await page.screenshot({ path: 'e2e/capturas/barra-escritorio.png', fullPage: false });

    expect(
      items.length,
      'La barra lateral no tiene ningún destino. Sale de GET /me/modules: o la ' +
        'llamada falló, o el registro no trae módulos activos.',
    ).toBeGreaterThan(3);

    await expect(page.getByRole('button', { name: 'Perfil', exact: true })).toBeVisible();
  });

  test('la barra abre los ajustes reales sobre la vista actual y recupera el foco', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/contactos');
    const url = page.url();
    const boton = page.getByRole('button', { name: 'Perfil', exact: true });
    const perfil = page.getByRole('menu', { name: 'Perfil', exact: true });
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
    await boton.press('Enter');
    await expect(perfil.getByRole('menuitem', { name: 'Cerrar sesión', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(boton).toBeFocused();
    await boton.click();
    await perfil.getByRole('menuitem', { name: 'Configuración', exact: true }).click();
    const configuracion = page.getByRole('dialog', { name: 'Configuración', exact: true });
    const secciones = configuracion.getByRole('navigation', { name: 'Secciones de configuración' });
    await expect(secciones.getByRole('button', { name: 'Perfil', exact: true })).toBeVisible();
    for (const seccion of ['Equipo', 'Roles', 'Avisos']) {
      await expect(secciones.getByRole('button', { name: seccion, exact: true })).toBeVisible();
    }
    await secciones.getByRole('button', { name: 'Equipo', exact: true }).click();
    await expect(configuracion.getByRole('heading', { name: 'Tu equipo' })).toBeVisible();
    await expect(page).toHaveURL(url);
    await page.keyboard.press('Escape');
    await expect(configuracion).toBeHidden();
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
    await expect(boton).toBeFocused();
    await expect(page).toHaveURL(url);
  });

  test('en celular se puede abrir', async ({ page }) => {
    await page.goto('/');
    // En celular la barra está fuera de pantalla: sin el botón que la abre, no
    // hay ninguna forma de llegar al menú.
    const abrir = page.getByRole('button', { name: /barra|sidebar|menú/i });
    await expect(abrir).toBeVisible();
    await abrir.click();
    const items = await destinos(page);
    console.log(`celular · destinos tras abrir (${items.length}):`, JSON.stringify(items));
    await page.screenshot({ path: 'e2e/capturas/barra-celular.png' });
    expect(items.length).toBeGreaterThan(3);

    const barra = page.getByRole('dialog', { name: 'Menú principal', exact: true });
    await barra.getByRole('button', { name: 'Perfil', exact: true }).click();
    await page.getByRole('menu', { name: 'Perfil', exact: true }).getByRole('menuitem', { name: 'Configuración', exact: true }).click();
    const configuracion = page.getByRole('dialog', { name: 'Configuración', exact: true });
    await expect(configuracion).toBeVisible();
    await expect(barra).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(configuracion).toBeHidden();
    await expect(abrir).toBeFocused();
  });
});
