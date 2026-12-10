import { expect, test, type Page } from '@playwright/test';
import { elegirPorValor } from './select';
import { comoAdmin } from './como-admin';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const auth = JSON.parse(readFileSync(join(__dirname, '.auth.json'), 'utf8'));
test.beforeEach(async ({ page }) => {
  await page.addInitScript((auth) => {
    localStorage.setItem('iaxti-tenant', auth.tenantId);
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      access_token: auth.accessToken, token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'e2e',
      user: { id: auth.userId, aud: 'authenticated', email: 'supervisora@e2e.cl' },
    }));
  }, auth);
});

async function comprobarAccion(page: Page, titulo: string, accion: string, destino: string) {
  const vacio = page.getByRole('region', { name: titulo, exact: true });
  await expect(vacio).toBeVisible();
  await expect(vacio.getByRole('link', { name: accion })).toHaveAttribute('href', destino);
}

test('contactos: distingue cartera vacía de búsqueda y permite limpiarla', async ({ page }) => {
  await page.route('**/v1/contacts?*', (r) => r.fulfill({ json: { items: [], nextCursor: null } }));
  await page.goto('/contactos');
  await comprobarAccion(page, 'Aquí empieza tu cartera de contactos', 'Importar contactos', '/contactos/importar');
  await page.getByRole('searchbox', { name: 'Buscar contactos' }).fill('carlos');
  await expect(page.getByRole('heading', { name: 'Nada con “carlos”' })).toBeVisible();
  await page.getByRole('button', { name: 'Limpiar búsqueda' }).click();
  await expect(page.getByRole('searchbox', { name: 'Buscar contactos' })).toHaveValue('');
  await expect(page.getByRole('heading', { name: 'Aquí empieza tu cartera de contactos' })).toBeVisible();
});

test('bandeja: ofrece conectar el canal, cambiar de cola y limpiar una búsqueda', async ({ page }) => {
  await page.route((url) => url.pathname === '/v1/conversations', (r) => r.fulfill({ json: { items: [] } }));
  await page.route((url) => url.pathname === '/v1/search', (r) => r.fulfill({ json: [] }));
  await page.goto('/bandeja');
  await comprobarAccion(page, 'Todavía no te escribe nadie', 'Conectar WhatsApp', '/ajustes/canales');
  const lista = page.getByRole('region', { name: 'Conversaciones', exact: true });
  await lista.getByRole('button', { name: 'Filtros Todas', exact: true }).click();
  await Promise.all([
    page.waitForRequest((request) => {
      const url = new URL(request.url());
      return url.pathname === '/v1/conversations' && url.searchParams.get('view') === 'mi_cola';
    }),
    page.getByRole('menuitemradio', { name: 'Mi cola', exact: true }).click(),
  ]);
  await expect(lista.getByRole('button', { name: 'Filtros Mi cola', exact: true })).toBeVisible();
  const colaVacia = lista.getByRole('region', { name: 'Esta cola está al día', exact: true });
  await colaVacia.getByRole('button', { name: 'Ver todas las conversaciones' }).click();
  await expect(page.getByRole('heading', { name: 'Todavía no te escribe nadie' })).toBeVisible();
  const buscar = page.getByRole('searchbox', { name: 'Buscar en mensajes y notas' });
  await buscar.fill('carlos');
  await buscar.press('Enter');
  await expect(page.getByRole('heading', { name: 'Nada con “carlos”' })).toBeVisible();
  await page.getByRole('button', { name: 'Limpiar búsqueda' }).click();
  await expect(buscar).toHaveValue('');
});

test('la bandeja sin conversaciones deja UN panel vacío, y no enseña atajos', async ({ page }) => {
  // Antes de #1109, a 1280 el chat (416 px) y la ficha (288 px) eran 704 de
  // los 1024 de ancho útil —el 69%— y los dos decían que estaban vacíos. Eso
  // sigue valiendo: UN vacío, no dos.
  //
  // Lo que cambió en #1165 es la otra mitad. Esta prueba afirmaba que el
  // panel que queda muestra la chuleta de atajos, «lo único útil cuando no
  // hay nada elegido». La premisa dejó de ser cierta: desde que la bandeja
  // abre con la primera conversación puesta, «sin selección» en escritorio
  // solo pasa cuando la bandeja está VACÍA —y a quien todavía no recibió un
  // mensaje, `j / k` no le sirve de nada—. La chuleta sigue detrás del «?».
  //
  // Y por eso la lista se vacía a mano: sin eso, este panel ya no aparece.
  await page.route('**/v1/conversations**', (r) => r.fulfill({ json: { items: [] } }));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/bandeja');
  const lista = page.getByRole('region', { name: 'Conversaciones' });
  await expect(lista).toBeVisible();

  // UN vacío, no dos: la ficha no se dibuja sin conversación elegida.
  await expect(page.getByRole('region', { name: 'Ficha del contacto' })).toHaveCount(0);

  const chat = page.getByRole('region', { name: 'Conversación', exact: true });
  // El texto de la lista vacía (#1326): un estado, no dos que se desmientan.
  await expect(chat.getByText('Cuando un cliente escriba, su conversación abre acá.')).toBeVisible();
  await expect(chat.getByText(/Elige una conversación/)).toHaveCount(0);
  await expect(chat.getByText('Siguiente / anterior conversación')).toHaveCount(0);

  // El estado «abriendo» NO se prueba acá: contra localhost dura lo que dura
  // un fetch, así que la prueba sería una carrera contra la velocidad de la
  // máquina. Vive en tests/abriendo-no-es-sin-elegir.test.tsx, donde el estado
  // es un dato en vez de un instante (#564).
});

test('oportunidades sin embudo indican dónde configurarlo', async ({ page }) => {
  await page.route('**/v1/pipelines', (r) => r.fulfill({ json: [] }));
  await page.goto('/oportunidades');
  await comprobarAccion(page, 'Prepara las etapas de tus ventas', 'Configurar mi negocio', '/ajustes/ia');
});

test('plantillas y automatizaciones enfocan el control que inicia la tarea', async ({ page }) => {
  // Las dos son pantallas de configuración, o sea de ADMIN (#815).
  await comoAdmin(page, auth);
  await page.route('**/v1/plantillas', (r) => r.fulfill({ json: [] }));
  await page.goto('/ajustes/plantillas');
  await page.getByRole('button', { name: 'Escribir una plantilla' }).click();
  await expect(page.locator('#nombre-plantilla')).toBeFocused();
  await page.route('**/v1/automations{,/runs}', (r) => r.fulfill({ json: [] }));
  await page.goto('/ajustes/automatizaciones');
  await page.getByRole('button', { name: 'Elegir rubro' }).click();
  await expect(page.getByRole('combobox', { name: 'Rubro' })).toBeFocused();
});

test('reportes explica el período sin actividad y lleva a atender', async ({ page }) => {
  await page.route('**/v1/analytics/dashboard?*', (r) => r.fulfill({ json: {
    metrics: { ia_costo_usd: 0 }, definiciones: {}, porDia: [],
    primeraRespuesta: { medianaSeg: null, p90Seg: null, muestras: 0 }, sinResponderAhora: 0, tasaCierre: null,
  } }));
  await page.goto('/reportes');
  await comprobarAccion(page, 'Todavía no hay movimiento en este período', 'Abrir la bandeja', '/bandeja');
});

const progreso = {
  estadoRegistrado: 'registered', completo: false, siguiente: 'configured', desfase: [],
  pasos: [
    { id: 'configured', titulo: 'Crea tu asistente', ayuda: 'Cuéntale a IAxTi a qué te dedicas.', opcional: false, hecho: false, bloqueado: false, detalle: null, fuente: 'verificado', ruta: '/ajustes/ia' },
    { id: 'whatsapp_connected', titulo: 'Conecta tu WhatsApp', ayuda: 'Conecta el número del negocio.', opcional: false, hecho: true, bloqueado: false, detalle: null, fuente: 'verificado', ruta: '/ajustes/canales' },
    { id: 'team_invited', titulo: 'Invita a tu equipo', ayuda: 'Invita a quienes atienden.', opcional: true, hecho: false, bloqueado: false, detalle: null, fuente: 'historial', ruta: '/ajustes/equipo' },
  ],
};

test('el avance usa hechos del servidor, se refresca al volver y deja de mostrar pendientes al completar', async ({ page }) => {
  let completo = false;
  await page.route('**/v1/onboarding', (r) => r.fulfill({ json: completo ? { ...progreso, completo: true, siguiente: null, pasos: progreso.pasos.map((p) => ({ ...p, hecho: true })) } : progreso }));
  await page.goto('/');
  await expect(page.getByText('Te falta un paso para empezar a atender.')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '1');
  await expect(page.getByRole('progressbar')).toHaveAttribute('max', '2');
  await expect(page.getByRole('link', { name: 'Hacerlo ahora' })).toHaveAttribute('href', '/ajustes/ia');
  completo = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.getByRole('button', { name: 'Mostrar resumen del negocio', exact: true }).click();
  const resumen = page.getByRole('dialog', { name: 'Resumen del negocio', exact: true });
  await expect(resumen.getByRole('heading', { name: 'Tu negocio está en marcha' })).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
});

test('un fallo permite reintentar; el 403 conserva la bienvenida', async ({ page }) => {
  let status = 503;
  await page.route('**/v1/onboarding', (r) => r.fulfill({ status, json: {} }));
  await page.goto('/');
  await expect(page.getByRole('status').filter({ hasText: 'No pudimos cargar tu avance' })).toBeVisible();
  status = 403;
  await page.getByRole('button', { name: 'Actualizar avance' }).click();
  const bandeja = page.getByRole('link', { name: 'Ir a la bandeja', exact: true });
  await expect(bandeja).toBeVisible();
  await expect(bandeja).toHaveAttribute('href', '/bandeja');
  await expect(page.getByRole('region', { name: 'Actualizar puesta en marcha' })).toHaveCount(0);
});

test('cambiar de negocio descarta el progreso del anterior', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const segundo = '00000000-0000-4000-8000-000000000298';
  await page.route('**/v1/me', (r) => r.fulfill({ json: { tenants: [
    { tenantId: auth.tenantId, tenantName: 'Negocio inicial', roleName: 'ADMIN' },
    { tenantId: segundo, tenantName: 'Otro negocio', roleName: 'ADMIN' },
  ] } }));
  await page.route('**/v1/onboarding', (r) => r.fulfill({ json: r.request().headers()['x-tenant-id'] === segundo ? { ...progreso, siguiente: 'whatsapp_connected', pasos: progreso.pasos.map((p) => ({ ...p, hecho: p.id === 'configured' })) } : progreso }));
  await page.goto('/');
  const siguiente = page.getByRole('list', { name: 'Pasos de puesta en marcha' }).getByRole('listitem').filter({
    has: page.getByRole('link', { name: 'Hacerlo ahora', exact: true }),
  });
  await expect(siguiente.getByRole('heading')).toHaveText('Crea tu asistente');
  await elegirPorValor(page, { nombre: 'Negocio' }, segundo);
  await expect(siguiente.getByRole('heading')).toHaveText('Conecta tu WhatsApp');
});

for (const modo of ['dia', 'noche']) {
  test(`estado vacío a 360 px en ${modo}, sin desborde y con foco Pulso`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 900 });
    await page.route('**/v1/contacts?*', (r) => r.fulfill({ json: { items: [], nextCursor: null } }));
    await page.goto('/contactos');
    const vacio = page.getByRole('region', { name: 'Aquí empieza tu cartera de contactos' });
    await expect(vacio).toBeVisible();
    await page.evaluate((modo) => document.documentElement.setAttribute('data-mode', modo), modo);
    await page.keyboard.press('Tab');
    const accion = vacio.getByRole('link', { name: 'Importar contactos' });
    await accion.focus();
    expect(await accion.evaluate((el) => getComputedStyle(el).outlineWidth)).toBe('2px');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const carpeta = join(__dirname, '../../../docs/evidencias/298');
    mkdirSync(carpeta, { recursive: true });
    await page.screenshot({ path: join(carpeta, `vacio-${modo}-360.png`), fullPage: true });
    await page.route('**/v1/onboarding', (r) => r.fulfill({ json: progreso }));
    await page.goto('/');
    await expect(page.getByRole('progressbar')).toBeVisible();
    await page.evaluate((modo) => document.documentElement.setAttribute('data-mode', modo), modo);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: join(carpeta, `avance-${modo}-360.png`), fullPage: true });
  });
}
