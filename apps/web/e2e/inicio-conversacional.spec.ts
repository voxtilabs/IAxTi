import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const auth = JSON.parse(readFileSync(join(__dirname, '.auth.json'), 'utf8'));
const siguienteSugerencia = '¿Qué tengo pendiente hoy?';
const primerPaso = 'Recibe tu primer mensaje';
const progresoCompleto = {
  estadoRegistrado: 'configured',
  completo: true,
  siguiente: null,
  desfase: [],
  pasos: [
    { id: 'first_message', titulo: primerPaso, ayuda: 'Se verifica cuando llega el mensaje.', opcional: false, hecho: true,
      bloqueado: false, detalle: null, fuente: 'verificado', ruta: '/bandeja' },
  ],
};

async function preparar(page: Page, tenantId: string, modo: 'dia' | 'noche' = 'noche') {
  await page.addInitScript(({ acceso, userId, tenantId, modo }) => {
    localStorage.setItem('iaxti-tenant', tenantId);
    localStorage.setItem('pulso-mode', modo);
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      access_token: acceso, token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'e2e',
      user: { id: userId, aud: 'authenticated', email: 'supervisora@e2e.cl' },
    }));
  }, { acceso: auth.accessToken, userId: auth.userId, tenantId, modo });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/v1/agents/diagnostico', (ruta) => ruta.fulfill({ json: { problema: null, pasos: [] } }));
}

for (const [width, height] of [[1374, 690], [393, 740]] as const) {
  test(`a ${width} px el tema conserva el saludo, el borrador y el buscador`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await preparar(page, auth.tableTenantId);
    await page.route('**/v1/onboarding', (ruta) => ruta.fulfill({ json: progresoCompleto }));
    await page.goto('/');

    const inicio = page.getByRole('region', { name: 'Asistente de IAxTi', exact: true });
    const subtitulo = inicio.getByText('Pregunta por tus conversaciones, pendientes y resultados.', { exact: true });
    const texto = inicio.getByRole('textbox', { name: 'Pídele algo a IAxTi' });
    const enviar = inicio.getByRole('button', { name: 'Enviar', exact: true });
    const tema = page.getByRole('button', { name: 'Cambiar entre modo día y modo noche' });
    const buscador = page.getByRole('dialog', { name: 'Buscar o ir a una pantalla', exact: true });
    await expect(texto).toBeEditable();
    await texto.fill('Revisar mis pendientes');

    const medirInicio = async () => {
      await page.evaluate(() => document.fonts.ready);
      return Promise.all([subtitulo, texto, enviar].map((elemento) => elemento.boundingBox()));
    };
    const medirBuscador = async () => {
      await page.keyboard.press('Control+k');
      await expect(buscador.getByRole('combobox')).toBeFocused();
      await expect(buscador).toHaveCSS('translate', 'none');
      const caja = await buscador.boundingBox();
      const campo = await buscador.getByRole('combobox').boundingBox();
      await page.keyboard.press('Escape');
      await expect(buscador).toBeHidden();
      return [caja, campo];
    };

    const inicioNoche = await medirInicio();
    const buscadorNoche = await medirBuscador();
    await tema.click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'dia');
    await expect(texto).toHaveValue('Revisar mis pendientes');
    await expect.poll(medirInicio).toEqual(inicioNoche);
    expect(await medirBuscador()).toEqual(buscadorNoche);

    await tema.click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'noche');
    await expect(texto).toHaveValue('Revisar mis pendientes');
    await expect.poll(medirInicio).toEqual(inicioNoche);

    const ruta = page.url();
    await page.getByRole('button', { name: 'Configuración', exact: true }).click();
    const ajustes = page.getByRole('dialog', { name: 'Configuración', exact: true });
    if (width <= 700) {
      await ajustes.getByRole('navigation', { name: 'Secciones de configuración' })
        .getByRole('button', { name: 'Perfil', exact: true }).click();
    }
    const selector = ajustes.getByRole('combobox', { name: 'Tema' });
    await expect(selector).toHaveText('Oscuro');
    await expect(ajustes).toHaveCSS('translate', 'none');
    const cajaOscuro = await selector.boundingBox();
    await selector.click();
    await page.getByRole('option', { name: 'Claro', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'dia');
    await expect(selector).toHaveText('Claro');
    await expect(selector).toBeFocused();
    await expect.poll(() => selector.boundingBox()).toEqual(cajaOscuro);
    await expect(page).toHaveURL(ruta);

    await ajustes.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await expect(texto).toHaveValue('Revisar mis pendientes');
    await expect.poll(medirInicio).toEqual(inicioNoche);
  });
}

test('Inicio ofrece la consulta visual y el mismo hilo de Pídeselo a IAxTi', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await preparar(page, auth.tableTenantId);
  await page.route('**/v1/onboarding', (ruta) => ruta.fulfill({ json: progresoCompleto }));
  await page.route(/\/v1\/agente-general\/sugerencias\?/, (ruta) => ruta.fulfill({
    json: { sugerencias: [siguienteSugerencia, 'Revisa mis oportunidades abiertas'] },
  }));
  const consultas: unknown[] = [];
  await page.route('**/v1/agente-general', (ruta) => {
    consultas.push(ruta.request().postDataJSON());
    return ruta.fulfill({ json: { texto: 'Revisé el negocio de prueba.', pasos: [], propuesta: null, truncada: false } });
  });

  await page.goto('/');
  const inicio = page.getByRole('region', { name: 'Asistente de IAxTi', exact: true });
  await expect(inicio.getByRole('heading', { name: '¿Por dónde partimos?', exact: true })).toBeVisible();
  await expect(inicio).toHaveCSS('background-image', /radial-gradient/);
  const enviar = inicio.getByRole('button', { name: 'Enviar', exact: true });
  await expect(enviar).toHaveText('');
  await expect(enviar).toBeDisabled();

  const sugerencia = inicio.getByRole('button', { name: siguienteSugerencia, exact: true });
  await expect(sugerencia).toBeVisible();
  await sugerencia.click();
  await expect(inicio.getByText('Revisé el negocio de prueba.', { exact: true })).toBeVisible();
  expect(consultas).toEqual([{
    pantalla: 'inicio',
    turnos: [{ role: 'user', content: siguienteSugerencia }],
  }]);

  await page.getByRole('button', { name: 'Pedirle algo a IAxTi', exact: true }).click();
  const popup = page.getByRole('dialog', { name: 'Pídeselo a IAxTi' });
  await expect(popup.getByText('Revisé el negocio de prueba.', { exact: true })).toBeVisible();
  await expect(popup.getByText(siguienteSugerencia, { exact: true })).toBeVisible();
  await expect(popup.getByRole('textbox', { name: 'Pídele algo a IAxTi' })).toHaveCSS('resize', 'none');
  await expect(popup.getByRole('log').locator('.iaxti-asistente-desplazamiento')).toHaveCSS('scrollbar-width', 'none');
});

test('en móvil, Resumen conserva la guía completa y devuelve el foco', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await preparar(page, auth.tableTenantId, 'dia');
  await page.route('**/v1/onboarding', (ruta) => ruta.fulfill({ json: progresoCompleto }));
  await page.goto('/');

  const abrir = page.getByRole('button', { name: 'Mostrar resumen del negocio', exact: true });
  await abrir.click();
  let resumen = page.getByRole('dialog', { name: 'Resumen del negocio', exact: true });
  await expect(resumen).toHaveAttribute('aria-modal', 'true');
  await expect(resumen.getByRole('heading', { name: 'Tu negocio está en marcha' })).toBeVisible();
  await expect(resumen.getByRole('link', { name: 'Ir a la bandeja' })).toHaveAttribute('href', '/bandeja');

  await resumen.getByRole('button', { name: 'Ver puesta en marcha' }).click();
  const guia = page.getByRole('dialog', { name: 'Puesta en marcha de tu negocio', exact: true });
  await expect(guia.getByRole('list', { name: 'Pasos de puesta en marcha' }).getByRole('heading', { name: primerPaso })).toBeVisible();
  const volver = guia.getByRole('button', { name: 'Volver al resumen del negocio' });
  await expect(volver).toBeFocused();
  await volver.click();

  resumen = page.getByRole('dialog', { name: 'Resumen del negocio', exact: true });
  await expect(resumen.getByRole('button', { name: 'Ver puesta en marcha' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(resumen).toHaveCount(0);
  await expect(abrir).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Inicio conserva Bandeja y no solicita sugerencias sin permiso', async ({ page }) => {
  await preparar(page, auth.tenantId, 'dia');
  await page.route('**/v1/onboarding', (ruta) => ruta.fulfill({ status: 403, json: {} }));
  await page.route('**/v1/arranque', async (ruta) => {
    const respuesta = await ruta.fetch();
    const arranque = await respuesta.json();
    await ruta.fulfill({
      response: respuesta,
      json: { ...arranque, permisos: (arranque.permisos ?? []).filter((permiso: string) => permiso !== 'agents.use') },
    });
  });
  let consultas = 0;
  page.on('request', (peticion) => {
    const ruta = new URL(peticion.url()).pathname;
    if (ruta === '/v1/agente-general/sugerencias' || ruta === '/v1/agents/diagnostico') consultas++;
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Todo lo que llega, en un solo lugar' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ir a la bandeja', exact: true })).toHaveAttribute('href', '/bandeja');
  await expect(page.getByRole('textbox', { name: 'Pídele algo a IAxTi' })).toHaveCount(0);
  expect(consultas).toBe(0);
});

test('Inicio muestra la causa antes de aceptar una consulta si falla la IA', async ({ page }) => {
  await preparar(page, auth.tableTenantId);
  await page.route('**/v1/onboarding', (ruta) => ruta.fulfill({ json: progresoCompleto }));
  await page.route('**/v1/agents/diagnostico', (ruta) => ruta.fulfill({
    json: { problema: 'proveedor', pasos: [
      { id: 'proveedor', titulo: 'Proveedor sin configurar', estado: 'mal', detalle: 'Falta habilitar el proveedor.' },
    ] },
  }));

  await page.goto('/');
  const inicio = page.getByRole('region', { name: 'Asistente de IAxTi', exact: true });
  await expect(inicio.getByRole('status')).toContainText('Proveedor sin configurar');
  await expect(inicio.getByRole('link', { name: 'Ver qué falta' })).toHaveAttribute('href', '/ajustes/ia/detalle');
  await expect(inicio.getByRole('textbox', { name: 'Pídele algo a IAxTi' })).toHaveAttribute('readonly', '');
  await expect(inicio.getByRole('button', { name: 'Enviar', exact: true })).toBeDisabled();

  await page.getByRole('button', { name: 'Pedirle algo a IAxTi', exact: true }).click();
  const popup = page.getByRole('dialog', { name: 'Pídeselo a IAxTi' });
  await expect(popup.getByRole('status')).toContainText('Proveedor sin configurar');
  await expect(popup.getByRole('button', { name: 'Pedir', exact: true })).toBeDisabled();
  await popup.getByRole('link', { name: 'Ver qué falta', exact: true }).click();
  await expect(page).toHaveURL(/\/ajustes\/ia\/detalle$/);
  await expect(popup).toHaveCount(0);
});
